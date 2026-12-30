import { DOCUMENT, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminPlaylistDetail, AdminPlaylistKind, PlaylistList, gapReasons } from '../../../domain/admin-playlist';
import { CardFigure, FiguresCardComponent } from '../../figures-card/figures-card.component';
import { SilentSyncComponent } from '../silent-sync/silent-sync.component';

/** Le délai avant de relire la fiche après une relance : la vérification passe par une file serveur, qui rend la main en quelques secondes. */
const RELOAD_DELAY_MS = 6000;
/** Les playlists converties : quand leur liste n'est pas en mémoire, le serveur la refait, une recherche espacée par morceau (de 20 s à plusieurs minutes selon la taille). La fiche se relit à ce rythme jusqu'à la voir, sans dépasser le nombre de relectures. */
const CONVERTED_KINDS: ReadonlySet<AdminPlaylistKind> = new Set(['spotify', 'apple_music']);
const CONVERSION_POLL_MS = 20_000;
const CONVERSION_POLLS = 18;
/** Tant que la recherche des versions jouables tourne, la fiche se relit à ce rythme (onglet visible seulement). */
const SEARCH_POLL_MS = 4000;
/** Une recherche arrêtée puis relancée peut attendre son tour derrière d'autres vérifications : la fiche se relit encore, tant qu'elle ne la voit pas repartir. */
const RESTART_POLL_MS = 10_000;
const RESTART_POLLS = 3;

/**
 * Le contenu de la page d'une playlist : son titre (celui que lisent les joueurs, le vrai barré dessous s'il est masqué), son déposant, son origine, et ses deux actions :
 * « Actualiser » relance la vérification, « Masquer le titre » cache le titre et l'image aux joueurs. Puis une carte de chiffres par sujet : les morceaux (avec
 * l'avancement de la recherche des versions jouables), les parties, les vérifications. « Détail » demande à la page d'ouvrir la liste derrière la carte (`PlaylistListComponent`).
 * Le composant tient les minuteries : la fiche se relit seule après une relance, et tant qu'une recherche tourne. Ni code de lien, ni pochette, ni audio.
 */
@Component({
  selector: 'app-playlist-detail',
  imports: [DatePipe, TranslatePipe, ButtonComponent, FiguresCardComponent, SilentSyncComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-4', 'data-testid': 'admin-playlist-detail', '(document:visibilitychange)': 'visible.set(isVisible())' },
  template: `
    @let d = detail();
    @let p = d.playlist;
    <header class="flex min-w-0 flex-col gap-3">
      <div class="min-w-0">
        <h1 class="wrap-anywhere text-2xl font-bold text-(--text-hi)" data-testid="playlist-title">{{ p.shownTitle }}</h1>
        @if (p.titleMasked) {
          <p class="wrap-anywhere text-sm text-(--text-muted)"><span class="sr-only">{{ 'admin.playlists.detail.maskedTitle' | translate }} </span><span class="line-through" data-testid="detail-masked-title">{{ p.title }}</span></p>
        }
        <p class="flex min-w-0 flex-wrap items-center gap-x-1.5 text-sm text-(--text-muted)" data-testid="playlist-facts">
          <span class="wrap-anywhere" data-testid="detail-owner">{{ 'admin.playlists.detail.submittedBy' | translate }} {{ p.creatorPseudo ?? '-' }}</span><span aria-hidden="true">·</span><span>{{ 'admin.playlists.kind.' + p.kind | translate }}</span>
          @if (d.originUrl) {
            <span aria-hidden="true">·</span><a [href]="d.originUrl" target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 items-center underline text-(--text-light)" data-testid="detail-origin">{{ 'admin.playlists.detail.origin' | translate }}</a>
          }
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-refresh" [disabled]="refreshing()" (click)="refresh.emit()">
          {{ (refreshing() ? 'admin.playlists.detail.refreshing' : 'admin.playlists.detail.refresh') | translate }}
        </button>
        <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-mask" [disabled]="masking()" (click)="maskRequested.emit(!p.titleMasked)">
          {{ (p.titleMasked ? 'admin.playlists.detail.unmaskTitle' : 'admin.playlists.detail.maskTitle') | translate }}
        </button>
      </div>
      @if (refreshQueued()) { <p class="text-sm text-(--text-muted)" role="status" data-testid="detail-refresh-queued">{{ (converting() ? 'admin.playlists.detail.conversionQueued' : 'admin.playlists.detail.refreshQueued') | translate }}</p> }
      @if (refreshErrorKey(); as key) { <p class="text-sm text-(--text-error)" role="alert" data-testid="detail-refresh-error">{{ key | translate }}</p> }
      @if (maskErrorKey(); as key) { <p class="text-sm text-(--text-error)" role="alert" data-testid="detail-mask-error">{{ key | translate }}</p> }
    </header>

    <div class="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start gap-4">
      <app-figures-card data-testid="card-tracks" titleKey="admin.playlists.detail.tracks" [figures]="trackFigures()" [lang]="lang()" [detail]="hasSilentList()" [open]="list() === 'silent'" [active]="list() === 'pool'" (opened)="listChosen.emit('silent')">
        <div class="flex flex-col gap-0.5 text-sm text-(--text-muted)">
          <p data-testid="detail-announced">{{ 'admin.playlists.detail.announced.' + form(p.announced ?? 0) | translate: { count: p.announced === null ? '-' : number().format(p.announced) } }}</p>
          @for (reason of gap(); track reason.key) {
            <p data-testid="detail-gap">{{ 'admin.playlists.detail.gap.' + reason.key + '.' + form(reason.count) | translate: { count: number().format(reason.count) } }}</p>
          }
        </div>
        @if (d.search; as search) { <app-silent-sync [search]="search" /> }
        @if (d.composition?.replaced || d.pool.length > 0) {
          <div class="-mb-2 flex flex-col">
            @if (d.composition?.replaced; as replaced) {
              <button type="button" class="inline-flex min-h-11 cursor-pointer items-center self-start text-left text-sm text-(--color-accent-2) hover:underline" data-testid="detail-replacements" (click)="replacementsRequested.emit(p.id)">
                {{ 'admin.playlists.detail.viewReplacements.' + form(replaced) | translate: { count: number().format(replaced) } }} ›
              </button>
            }
            @if (d.pool.length > 0) {
              <button type="button" class="inline-flex min-h-11 cursor-pointer items-center self-start text-left text-sm text-(--color-accent-2) hover:underline" data-testid="open-pool" [attr.aria-pressed]="list() === 'pool'" (click)="listChosen.emit('pool')">
                {{ 'admin.playlists.detail.menu.pool' | translate }} · {{ number().format(d.pool.length) }} ›
              </button>
            }
          </div>
        }
      </app-figures-card>

      <app-figures-card data-testid="card-games" titleKey="admin.playlists.detail.games" [figures]="gameFigures()" [lang]="lang()" [detail]="false" [active]="list() === 'tracks'">
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          <dt class="text-(--text-muted)">{{ 'admin.playlists.detail.challenges' | translate }}</dt>
          <dd class="m-0 text-right tabular-nums text-(--text-hi)" data-testid="detail-draws">{{ number().format(p.challenges) }}</dd>
          <dt class="text-(--text-muted)">{{ 'admin.playlists.detail.lastGame' | translate }}</dt>
          <dd class="m-0 text-right tabular-nums text-(--text-hi)">{{ p.lastPlayedAt ? (p.lastPlayedAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
          @if (p.sentSilent > 0) {
            <dt class="text-(--text-muted)">{{ 'admin.playlists.detail.alert' | translate }}</dt>
            <dd class="m-0 text-right text-(--color-warn)" data-testid="detail-alert">{{ 'admin.playlists.detail.alertValue.' + form(p.sentSilent) | translate: { count: number().format(p.sentSilent) } }}</dd>
          }
        </dl>
        @if (d.tracks.length > 0) {
          <button type="button" class="-mb-2 inline-flex min-h-11 cursor-pointer items-center self-start text-left text-sm text-(--color-accent-2) hover:underline" data-testid="open-tracks" [attr.aria-pressed]="list() === 'tracks'" (click)="listChosen.emit('tracks')">
            {{ 'admin.playlists.detail.menu.tracks' | translate }} · {{ number().format(d.tracks.length) }} ›
          </button>
        }
      </app-figures-card>

      <app-figures-card data-testid="card-checks" titleKey="admin.playlists.detail.checks" [open]="list() === 'history'" (opened)="listChosen.emit('history')">
        <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          <dt class="text-(--text-muted)">{{ 'admin.playlists.detail.checked' | translate }}</dt>
          <dd class="m-0 text-right tabular-nums" [style.color]="p.stale ? 'var(--color-warn)' : 'var(--text-hi)'" data-testid="detail-checked">{{ p.checkedAt ? (p.checkedAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
          <dt class="text-(--text-muted)">{{ 'admin.playlists.detail.next' | translate }}</dt>
          <dd class="m-0 text-right tabular-nums text-(--text-hi)" data-testid="detail-next">{{ p.nextCheckAt ? (p.nextCheckAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
        </dl>
      </app-figures-card>
    </div>
  `,
})
export class PlaylistDetailComponent {
  readonly detail = input.required<AdminPlaylistDetail>();
  readonly lang = input('fr');
  /** La liste ouverte dans la feuille (sa carte porte un liseré), `null` sans aucune. */
  readonly list = input<PlaylistList | null>(null);
  /** Une relance est en cours. */
  readonly refreshing = input(false);
  readonly refreshErrorKey = input<string | null>(null);
  /** La relance a été prise : un message annonce la mise à jour. */
  readonly refreshQueued = input(false);
  /** Le masque du titre est en cours d'écriture ; `maskErrorKey` : son refus. */
  readonly masking = input(false);
  readonly maskErrorKey = input<string | null>(null);
  /** « Actualiser » : relancer la vérification de cette playlist. */
  readonly refresh = output();
  /** « Masquer le titre » (`true`) ou « Rétablir le titre » (`false`). */
  readonly maskRequested = output<boolean>();
  readonly listChosen = output<PlaylistList>();
  /** « Voir ses N remplacements » : la revue des remplacements, limitée à cette playlist (son identifiant). */
  readonly replacementsRequested = output<number>();
  /** Quelques secondes après une relance prise : la page relit la fiche. */
  readonly reloadRequested = output();
  /** La recherche des versions jouables tourne : la page relit la fiche en silence. */
  readonly pollRequested = output();

  private readonly doc = inject(DOCUMENT);
  protected readonly visible = signal(this.isVisible());
  /** Les relectures qui restent à faire après la relance d'une recherche arrêtée. */
  private readonly restartPolls = signal(0);
  private readonly searching = computed(() => this.detail().search?.state === 'running');
  /** Relance prise, et la liste convertie est à refaire. */
  protected readonly converting = computed(() => this.refreshQueued() && this.detail().silent === null && CONVERTED_KINDS.has(this.detail().playlist.kind));
  protected readonly number = computed(() => new Intl.NumberFormat(this.lang()));
  private readonly plural = computed(() => new Intl.PluralRules(this.lang()));

  /** Rien derrière « Détail » quand aucun titre n'est muet ; une liste pas en mémoire se dit dans la feuille. */
  protected readonly hasSilentList = computed(() => {
    const { silent, playlist } = this.detail();
    return silent === null ? playlist.silent !== 0 : silent.length > 0;
  });

  /** Les écarts entre annoncés et la somme des trois chiffres (doublons, au-delà de la limite de lecture). */
  protected readonly gap = computed(() => {
    const composition = this.detail().composition;
    return composition ? gapReasons(composition) : [];
  });

  /** Jouables, muets et absents font le total annoncé (avec, plus rares, les écarts de `gap`). Les absents sont inconnus sans la liste ; les muets sans solution se lisent en rouge, une fois la recherche finie. */
  protected readonly trackFigures = computed<readonly CardFigure[]>(() => {
    const { playlist: p, composition } = this.detail();
    return [
      { id: 'playable', value: p.playable, labelKey: 'admin.playlists.figures.playable' },
      { id: 'silent', value: p.silent, labelKey: 'admin.playlists.figures.silent', color: (p.silent ?? 0) > 0 && !p.searching ? 'var(--color-fail)' : undefined },
      { id: 'missing', value: composition?.missing ?? null, labelKey: 'admin.playlists.figures.missing' },
    ];
  });

  protected readonly gameFigures = computed<readonly CardFigure[]>(() => {
    const p = this.detail().playlist;
    return [
      { id: 'games', value: p.sessions, labelKey: 'admin.playlists.figures.games' },
      { id: 'finished', value: p.finished, labelKey: 'admin.playlists.figures.finished' },
      { id: 'abandoned', value: p.abandoned, labelKey: 'admin.playlists.figures.abandoned' },
    ];
  });

  constructor() {
    effect(onCleanup => {
      if (!this.refreshQueued() || this.converting()) return;
      const stopped = untracked(() => ['idle', 'stalled', 'unavailable'].includes(this.detail().search?.state ?? ''));
      const timer = setTimeout(() => {
        this.restartPolls.set(stopped ? RESTART_POLLS : 0);
        this.reloadRequested.emit();
      }, RELOAD_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });
    effect(onCleanup => {
      if (!this.converting()) return;
      let left = CONVERSION_POLLS;
      const timer = setInterval(() => {
        left--;
        // Toujours rien au bout du compte : la page relit une dernière fois et cesse d'annoncer la mise à jour.
        if (left === 0) this.reloadRequested.emit();
        else if (left > 0 && this.visible()) this.pollRequested.emit();
      }, CONVERSION_POLL_MS);
      onCleanup(() => clearInterval(timer));
    });
    effect(onCleanup => {
      const left = this.restartPolls();
      if (left === 0 || this.searching() || !this.visible()) return;
      const timer = setTimeout(() => {
        this.restartPolls.set(left - 1);
        this.pollRequested.emit();
      }, RESTART_POLL_MS);
      onCleanup(() => clearTimeout(timer));
    });
    effect(onCleanup => {
      if (!this.searching() || !this.visible()) return;
      const timer = setInterval(() => this.pollRequested.emit(), SEARCH_POLL_MS);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected isVisible(): boolean {
    return this.doc.visibilityState !== 'hidden';
  }

  protected form(count: number): 'one' | 'other' {
    return this.plural().select(count) === 'one' ? 'one' : 'other';
  }
}

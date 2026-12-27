import { DOCUMENT, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { AdminMutedTrack, AdminPlaylistDetail, AdminRefreshRun, AdminRefreshRunDetail, gapReasons } from '../../../domain/admin-playlist';
import { AdminLoadErrorComponent } from '../../load-state/admin-load-error.component';
import { MutedTracksComponent } from '../muted-tracks/muted-tracks.component';
import { PlaylistHistoryComponent } from '../playlist-history/playlist-history.component';
import { PlaylistPoolComponent } from '../playlist-pool/playlist-pool.component';
import { SilentSyncComponent } from '../silent-sync/silent-sync.component';
import { trackTone } from '../track-tone';
import { MutedExport, koTracks } from '../../../domain/muted-tracks';

/** Le délai avant de relire la fiche après une relance : la vérification passe par une file serveur, qui rend la main en quelques secondes. */
const RELOAD_DELAY_MS = 6000;
/** Le même délai quand la liste d'une playlist Spotify n'est pas en mémoire : le serveur la reconvertit (une centaine de recherches espacées, une quinzaine de secondes). */
const CONVERSION_DELAY_MS = 20_000;
/** Tant que la recherche des versions jouables tourne, la fiche se relit à ce rythme (onglet visible seulement). */
const SEARCH_POLL_MS = 4000;
/** Une recherche arrêtée puis relancée peut attendre son tour derrière d'autres vérifications : la fiche se relit encore, tant qu'elle ne la voit pas repartir. */
const RESTART_POLL_MS = 10_000;
const RESTART_POLLS = 3;

/** Les listes de la fiche : les titres muets, le dernier tirage, les morceaux ajoutés à la main et le journal des vérifications. */
export type DetailSection = 'silent' | 'tracks' | 'pool' | 'history';

/**
 * La fiche d'une playlist : le déposant, les dates de vérification, les compteurs, l'avancement de la recherche des versions jouables (la fiche se relit seule tant qu'elle
 * tourne), puis ses listes (titres muets sans solution, morceaux du défi le plus récent avec
 * leur état, pool d'une playlist faite à la main ou convertie avec la version jouable de chaque muet qui en a une, journal des vérifications). Sur PC (`wide`), les
 * listes sont des onglets sous la fiche, les muets ouverts d'office ; sur téléphone, la fiche est courte et chaque ligne ouvre l'écran d'une liste. La page tient la liste
 * ouverte dans l'adresse (`list`), pour que Retour du navigateur revienne à la fiche.
 * Deux actions : « Actualiser » relance la vérification, « Masquer le titre » cache le titre et l'image aux joueurs, qui lisent un titre générique (« Voir ses N remplacements » ne fait qu'ouvrir la revue des remplacements sur cette playlist). Ni code de lien, ni pochette, ni audio.
 */
@Component({
  selector: 'app-playlist-detail',
  imports: [DatePipe, TranslatePipe, ButtonComponent, AdminLoadErrorComponent, MutedTracksComponent, PlaylistHistoryComponent, PlaylistPoolComponent, SilentSyncComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4', 'data-testid': 'admin-playlist-detail', '(document:visibilitychange)': 'visible.set(isVisible())' },
  template: `
    @if (detail(); as d) {
      @if (subScreen(); as name) {
        <div class="sticky -top-4 z-10 -mx-4 -mt-4 flex items-center gap-2 px-4 py-2 bg-(--bg-surface-2)" data-testid="detail-back-row">
          <button type="button" data-testid="detail-back" (click)="listChosen.emit(null)" [attr.aria-label]="'admin.playlists.detail.back' | translate"
            class="inline-flex size-11 shrink-0 items-center justify-center rounded-(--radius-button) text-lg cursor-pointer" style="border:1px solid var(--border-neutral);color:var(--text-light)"><span aria-hidden="true">‹</span></button>
          <h3 class="text-base font-semibold text-(--text-hi)" data-testid="detail-screen-title">
            {{ 'admin.playlists.detail.menu.' + name | translate }}@if (countOf(name) !== null) {<span class="tabular-nums"> · {{ countOf(name) }}</span>}
          </h3>
        </div>
      } @else {
        <dl class="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          @if (d.playlist.titleMasked) {
            <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.maskedTitle' | translate }}</dt>
            <dd class="line-through break-words" data-testid="detail-masked-title">{{ d.playlist.title }}</dd>
          }
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.owner' | translate }}</dt>
          <dd data-testid="detail-owner">{{ d.playlist.creatorPseudo ?? '-' }} · {{ 'admin.playlists.kind.' + d.playlist.kind | translate }}</dd>
          @if (d.originUrl) {
            <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.origin' | translate }}</dt>
            <dd><a [href]="d.originUrl" target="_blank" rel="noopener noreferrer" class="underline text-(--text-hi)" data-testid="detail-origin">{{ 'admin.playlists.detail.originLink' | translate }}</a></dd>
          }
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.checked' | translate }}</dt>
          <dd data-testid="detail-checked" [style.color]="d.playlist.stale ? 'var(--color-warn)' : null">{{ d.playlist.checkedAt ? (d.playlist.checkedAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.next' | translate }}</dt>
          <dd data-testid="detail-next">{{ d.playlist.nextCheckAt ? (d.playlist.nextCheckAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.lastGame' | translate }}</dt>
          <dd>{{ d.playlist.lastPlayedAt ? (d.playlist.lastPlayedAt | date: 'dd/MM/yyyy HH:mm') : '-' }}</dd>
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.games' | translate }}</dt>
          <dd>{{ 'admin.playlists.detail.gamesValue' | translate: { sessions: d.playlist.sessions, finished: d.playlist.finished, abandoned: d.playlist.abandoned } }}</dd>
          <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.challenges' | translate }}</dt>
          <dd>{{ d.playlist.challenges }}</dd>
          @if (d.playlist.sentSilent > 0) {
            <dt style="color:var(--text-faint)">{{ 'admin.playlists.detail.alert' | translate }}</dt>
            <dd data-testid="detail-alert" style="color:var(--color-warn)">{{ ('admin.playlists.detail.alertValue.' + (d.playlist.sentSilent === 1 ? 'one' : 'other')) | translate: { count: d.playlist.sentSilent } }}</dd>
          }
        </dl>

        <div class="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-4" data-testid="detail-counters">
          @for (counter of counters(d); track counter.key) {
            <div class="rounded-(--radius-button) p-2" style="border:1px solid var(--border-neutral)">
              <b class="block text-base tabular-nums" [style.color]="counter.alert ? 'var(--color-fail)' : null">{{ counter.value ?? '-' }}</b>
              <small class="block text-(--text-muted)">{{ 'admin.playlists.detail.' + counter.key | translate }}</small>
              @if (counter.replaced) {
                <small class="block text-xs text-(--text-faint)" data-testid="detail-replaced">{{ ('admin.playlists.detail.replacedNote.' + (counter.replaced === 1 ? 'one' : 'other')) | translate: { count: counter.replaced } }}</small>
              }
            </div>
          }
        </div>
        @if (gap().length > 0) {
          <ul class="flex flex-col gap-0.5 text-xs text-(--text-muted)" data-testid="detail-gap">
            @for (reason of gap(); track reason.key) {
              <li>{{ ('admin.playlists.detail.gap.' + reason.key + '.' + (reason.count === 1 ? 'one' : 'other')) | translate: { count: reason.count } }}</li>
            }
          </ul>
        }

        @if (d.composition?.replaced; as replaced) {
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-replacements" (click)="replacementsRequested.emit(d.playlist.id)">
            {{ ('admin.playlists.detail.viewReplacements.' + (replaced === 1 ? 'one' : 'other')) | translate: { count: replaced } }}
          </button>
        }

        <div class="flex flex-col gap-1">
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-mask" [disabled]="masking()" (click)="maskRequested.emit(!d.playlist.titleMasked)">
            {{ (d.playlist.titleMasked ? 'admin.playlists.detail.unmaskTitle' : 'admin.playlists.detail.maskTitle') | translate }}
          </button>
          @if (maskErrorKey(); as key) { <p class="text-xs text-(--color-fail)" role="alert" data-testid="detail-mask-error">{{ key | translate }}</p> }
        </div>

        @if (d.search; as search) { <app-silent-sync [search]="search" /> }

        <div class="flex flex-col gap-1">
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-refresh" [disabled]="refreshing()" (click)="refresh.emit()">
            {{ (refreshing() ? 'admin.playlists.detail.refreshing' : 'admin.playlists.detail.refresh') | translate }}
          </button>
          @if (refreshQueued()) { <p class="text-xs text-(--text-muted)" role="status" data-testid="detail-refresh-queued">{{ 'admin.playlists.detail.refreshQueued' | translate }}</p> }
          @if (refreshErrorKey(); as key) { <p class="text-xs text-(--color-fail)" role="alert" data-testid="detail-refresh-error">{{ key | translate }}</p> }
        </div>

        @if (wide()) {
          <div class="flex flex-wrap gap-1.5" role="tablist" [attr.aria-label]="'admin.playlists.detail.lists' | translate">
            @for (entry of sections(); track entry.name) {
              <button type="button" role="tab" [attr.data-testid]="'detail-tab-' + entry.name" [attr.aria-selected]="section() === entry.name" (click)="listChosen.emit(entry.name)"
                class="min-h-11 px-3 rounded-(--radius-button) text-sm whitespace-nowrap cursor-pointer"
                [style.background]="section() === entry.name ? 'var(--bg-inactive)' : null" [style.border]="section() === entry.name ? '1px solid var(--text-hi)' : '1px solid var(--border-neutral)'" [style.color]="section() === entry.name ? 'var(--text-hi)' : 'var(--text-muted)'">
                {{ 'admin.playlists.detail.tab.' + entry.name | translate }}@if (entry.count !== null) {<span class="tabular-nums"> · {{ entry.count }}</span>}
              </button>
            }
          </div>
        } @else {
          <ul class="flex flex-col" data-testid="detail-menu">
            @for (entry of sections(); track entry.name) {
              <li style="border-top:1px solid var(--border-subtle)">
                <button type="button" [attr.data-testid]="'detail-row-' + entry.name" (click)="listChosen.emit(entry.name)" class="flex min-h-14 w-full items-center justify-between gap-2 text-left text-sm cursor-pointer">
                  <span style="color:var(--text-hi)">{{ 'admin.playlists.detail.menu.' + entry.name | translate }}</span>
                  <span class="shrink-0 tabular-nums text-(--text-muted)">{{ entry.count }} <span aria-hidden="true">›</span></span>
                </button>
              </li>
            }
          </ul>
          @if (d.silent?.length) {
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-export" (click)="exportRequested.emit('muted')">{{ 'admin.playlists.detail.muted.export' | translate }}</button>
            @if (ko(d.silent); as count) {
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="detail-export-ko" (click)="exportRequested.emit('ko')">{{ 'admin.playlists.detail.muted.exportKo' | translate: { count } }}</button>
            }
          }
        }
      }

      @switch (section()) {
        @case ('silent') {
          <app-muted-tracks [tracks]="d.silent" [wide]="wide()" [resetKey]="d.playlist.id" (exportRequested)="exportRequested.emit($event)" />
        }
        @case ('tracks') {
          <ul class="flex flex-col" data-testid="detail-tracks">
            @for (track of d.tracks; track track.position) {
              <li class="flex items-center justify-between gap-2 py-2 text-sm" style="border-top:1px solid var(--border-subtle)">
                <span class="min-w-0"><span class="block truncate">{{ track.title }}</span><span class="block truncate text-xs text-(--text-muted)">{{ track.artist }}</span></span>
                <span class="shrink-0 text-xs font-semibold" [style.color]="tone(track.state)">
                  {{ 'admin.playlists.trackState.' + track.state | translate }}
                  @if (track.substitution) { · {{ 'admin.playlists.substitution.' + track.substitution | translate }} }
                </span>
              </li>
            }
          </ul>
        }
        @case ('pool') {
          <app-playlist-pool [tracks]="d.pool" />
        }
        @case ('history') {
          <app-playlist-history [runs]="history()" [errorKey]="historyErrorKey()" [openRunId]="openRunId()" [runDetail]="runDetail()" [runErrorKey]="runErrorKey()"
            (chosen)="runChosen.emit($event)" (retry)="historyRequested.emit()" />
        }
      }
    } @else if (errorKey()) {
      <app-admin-load-error [messageKey]="errorKey()!" [traceId]="traceId()" (retry)="retry.emit()" />
    } @else {
      <p class="text-sm text-(--text-muted)" role="status" data-testid="detail-loading">{{ 'admin.playlists.detailLoading' | translate }}</p>
    }
  `,
})
export class PlaylistDetailComponent {
  /** La fiche lue ; `null` tant que la lecture n'a pas abouti. */
  readonly detail = input<AdminPlaylistDetail | null>(null);
  /** PC : des onglets et la liste des muets paginée ; téléphone : des lignes qui ouvrent chacune l'écran de leur liste. */
  readonly wide = input(false);
  /** La clé de traduction de l'échec de lecture, `null` sans échec. */
  readonly errorKey = input<string | null>(null);
  readonly traceId = input<string | null>(null);
  readonly retry = output();
  /** Une relance est en cours. */
  readonly refreshing = input(false);
  readonly refreshErrorKey = input<string | null>(null);
  /** La relance a été prise : un message annonce la mise à jour. */
  readonly refreshQueued = input(false);
  /** « Actualiser » : relancer la vérification de cette playlist. */
  readonly refresh = output();
  /** Le masque du titre est en cours d'écriture ; `maskErrorKey` : son refus. */
  readonly masking = input(false);
  readonly maskErrorKey = input<string | null>(null);
  /** « Masquer le titre » (`true`) ou « Rétablir le titre » (`false`). */
  readonly maskRequested = output<boolean>();
  /** La liste ouverte, tenue par l'adresse ; `null` ou inconnue : aucune (les muets sur PC, la fiche courte sur téléphone). */
  readonly list = input<string | null>(null);
  /** Une liste choisie (onglet, ligne), ou `null` pour revenir à la fiche. */
  readonly listChosen = output<DetailSection | null>();
  /** « Voir ses N remplacements » : la revue des remplacements, limitée à cette playlist (son identifiant). */
  readonly replacementsRequested = output<number>();
  /** « Exporter les muets (CSV) » : la page écrit le fichier de tous les titres muets. */
  readonly exportRequested = output<MutedExport>();

  protected ko(tracks: readonly AdminMutedTrack[]): number {
    return koTracks(tracks).length;
  }

  /** Les lignes du journal ; `null` tant qu'elles ne sont pas lues. */
  readonly history = input<readonly AdminRefreshRun[] | null>(null);
  readonly historyErrorKey = input<string | null>(null);
  readonly openRunId = input<number | null>(null);
  readonly runDetail = input<AdminRefreshRunDetail | null>(null);
  readonly runErrorKey = input<string | null>(null);
  /** L'historique s'ouvre (ou « Réessayer ») : la page lit le journal. */
  readonly historyRequested = output();
  readonly runChosen = output<number | null>();
  /** Quelques secondes après une relance prise : la page relit la fiche. */
  readonly reloadRequested = output();
  /** La recherche des versions jouables tourne : la page relit la fiche en silence. */
  readonly pollRequested = output();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  protected readonly visible = signal(this.isVisible());
  /** Les relectures qui restent à faire après la relance d'une recherche arrêtée. */
  private readonly restartPolls = signal(0);
  private readonly searching = computed(() => this.detail()?.search?.state === 'running');
  protected readonly tone = trackTone;

  /** Les listes proposées, avec leur effectif (`null` quand il n'est pas connu) ; pas de pool vide. */
  protected readonly sections = computed<readonly { name: DetailSection; count: number | null }[]>(() => {
    const detail = this.detail();
    if (!detail) return [];
    return [
      { name: 'silent', count: detail.silent?.length ?? null },
      { name: 'tracks', count: detail.tracks.length },
      ...(detail.pool.length > 0 ? [{ name: 'pool' as const, count: detail.pool.length }] : []),
      { name: 'history', count: null },
    ];
  });
  /** La liste montrée ; `null` sur la fiche courte du téléphone. */
  protected readonly section = computed<DetailSection | null>(() => this.sections().find(s => s.name === this.list())?.name ?? (this.wide() ? 'silent' : null));
  /** Téléphone : la liste qui occupe tout l'écran, à la place de la fiche. */
  protected readonly subScreen = computed(() => (this.wide() ? null : this.section()));

  protected countOf(name: DetailSection): number | null {
    return this.sections().find(s => s.name === name)?.count ?? null;
  }

  private focusOnNextRender(testId: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus(), { injector: this.injector });
  }

  constructor() {
    // Le journal se lit quand sa liste s'ouvre, par un clic comme par un lien.
    effect(() => {
      if (this.section() === 'history' && untracked(this.history) === null) untracked(() => this.historyRequested.emit());
    });
    // Téléphone : le focus suit l'écran, par nos boutons comme par le Retour du navigateur : sur Retour à l'ouverture d'une liste, sur sa ligne au retour à la fiche.
    let shown: DetailSection | null = null;
    effect(() => {
      const from = shown;
      shown = this.subScreen();
      if (shown !== from) this.focusOnNextRender(shown === null ? `detail-row-${from}` : 'detail-back');
    });
    effect(onCleanup => {
      if (!this.refreshQueued()) return;
      const converting = untracked(() => this.detail()?.playlist.kind === 'spotify' && this.detail()?.silent === null);
      const stopped = untracked(() => ['idle', 'stalled', 'unavailable'].includes(this.detail()?.search?.state ?? ''));
      const timer = setTimeout(() => {
        this.restartPolls.set(stopped ? RESTART_POLLS : 0);
        this.reloadRequested.emit();
      }, converting ? CONVERSION_DELAY_MS : RELOAD_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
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

  /** Les écarts qui n'ont pas de tuile (doublons, au-delà de la limite). */
  protected readonly gap = computed(() => { const c = this.detail()?.composition; return c ? gapReasons(c) : []; });

  /**
   * Les quatre compteurs de la fiche : jouables, muets et absents font le total annoncé (avec, plus rares, les écarts de `gap`) ; les remplacés parmi les jouables se disent sous eux.
   * Absents et remplacés sont inconnus sans la liste de la playlist ; les muets sans solution se lisent en rouge, une fois la recherche finie.
   */
  protected counters({ playlist: p, composition }: AdminPlaylistDetail): readonly { key: string; value: number | null; alert: boolean; replaced?: number }[] {
    return [
      { key: 'announced', value: p.announced, alert: false },
      { key: 'playable', value: p.playable, alert: false, replaced: composition?.replaced },
      { key: 'silent', value: p.silent, alert: (p.silent ?? 0) > 0 && !p.searching },
      { key: 'missing', value: composition?.missing ?? null, alert: false },
    ];
  }
}

import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { SessionStore } from '../../../core/session/session.store';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { StoragePort } from '../../../core/storage/storage.port';
import { ButtonComponent } from '../../../ui/button/button.component';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { GroupNews } from '../../data-access/group-news';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { startPlaylistsHeartbeat } from '../../data-access/playlists-heartbeat';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { PLAYLIST_INPUT_MAX } from '../../domain/challenge';
import { GroupAlert, blockAlerts, followedAlerts, hasAnyNews, isCollapsed, pendingAlerts, withCollapsed } from '../../domain/group-alert';
import { MyPlaylist } from '../../domain/my-playlists';
import { PlaylistRowState } from '../../ui/playlist-row/playlist-row.component';
import { PlaylistCoverCardComponent } from '../../ui/playlist-cover-card/playlist-cover-card.component';
import { PrepareProgressComponent } from '../../ui/prepare-progress/prepare-progress.component';
import { PLAYLISTS_TESTER_PERMISSION } from '../../domain/tester';
import { PlaylistLauncher, launchMessageKey } from '../launch/playlist-launcher';

/** Combien de pochettes la bande montre : les plus récentes, la bande défile, « Voir tout » mène à toutes. */
export const HOME_RECENT_COUNT = 8;

/** Ce que le navigateur retient du bloc « Défi de groupe » réduit : les codes des défis réduits (rien n'est envoyé au serveur). */
export const GROUP_ALERT_COLLAPSED_KEY = 'inseconds.playlists.groupAlert.collapsed';

/**
 * La tuile « Blind test maison » de l'accueil (entrée `HOME_MODE_ENTRIES`, après la carte amis, ou avant le pitch « Créer un groupe » d'un compte sans groupe une fois le défi fait). Sans cadre. Sans playlist : cinq ronds « + »
 * (le premier nommé « Ajouter ») qui ouvrent le champ, sous lequel on trouve la composition à la main. Avec : « Tes playlists », une bande de pochettes rondes (un toucher = ▶) et une ligne « Ajouter » (le champ s'ouvre sur place) / « Toutes les playlists ». Elle ne prend jamais la tête de l'accueil : le défi, puis son
 * résultat, gardent le seul focus. Pour un membre d'un groupe qui a un défi de groupe ouvert, un bloc violet « Défi de groupe » prend le haut de la tuile (une ligne par défi : « Léa te défie », puis son score et sa place une fois joué) ; il se réduit en gélule violette à droite du titre (le choix reste dans le navigateur) et allume le point de l'onglet Groupes tant qu'un défi attend le joueur. Sa place est gardée pendant la lecture de « Tes playlists ». Au lancement, elle ne s'affiche qu'aux testeurs. Elle embarque son propre client d'API (la tuile est chargée à la demande).
 */
@Component({
  selector: 'app-playlists-home-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, NgTemplateOutlet, RouterLink, TranslatePipe, PointsPipe, PlaylistCoverCardComponent, PrepareProgressComponent],
  providers: [providePlaylistsApi(), PlaylistLauncher],
  host: { class: 'block' },
  styles: `
    .alert-play { animation: alert-hop 0.7s ease-out 1; }
    @keyframes alert-hop { 0% { transform: translateY(0); } 30% { transform: translateY(-6px); } 55% { transform: translateY(0); } 75% { transform: translateY(-2px); } 100% { transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) { .alert-play { animation: none; } }
  `,
  template: `
    @if (visible() && !loaded()) {
      <!-- La place de la tuile (sans cadre, comme elle) pendant la lecture de « Tes playlists » : ce qui la suit ne saute pas quand elle arrive. -->
      <div class="mt-7 min-h-56" aria-hidden="true" data-testid="playlists-tile-placeholder"></div>
    } @else if (visible()) {
      <section class="mt-7" data-testid="playlists-tile">
        @if (alerts().length > 0 && !collapsed()) {
          <ng-container *ngTemplateOutlet="alertBlock" />
        }
        @if (recent().length === 0) {
          @if (alerts().length > 0 && collapsed() || followed().length > 0) {
            <div class="flex items-center justify-between gap-2">
              <span class="text-sm text-(--text-muted)">{{ 'playlists.tile.label' | translate }}</span>
              <span class="flex min-w-0 items-center justify-end gap-2">
                @if (alerts().length > 0 && collapsed()) {
                  <ng-container *ngTemplateOutlet="alertPill" />
                }
                @if (followed().length > 0) {
                  <ng-container *ngTemplateOutlet="followIcon" />
                }
              </span>
            </div>
          }
          <h2 class="slash-title font-(--font-display) text-[17px] font-extrabold text-(--text-hi)">{{ 'playlists.tile.title' | translate }}</h2>
          <!-- Cinq ronds à remplir, à la taille des pochettes : tous ouvrent le champ ; seul le premier est nommé (et le seul que lit un lecteur d'écran). -->
          <div class="-mr-5 mt-3 flex items-start gap-3.5 overflow-hidden" data-testid="playlists-tile-slots">
            @for (opacity of slots; track $index) {
              <button type="button" class="w-[72px] shrink-0 text-center touch-manipulation" [style.opacity]="opacity" [attr.data-testid]="$first ? 'playlists-tile-paste' : 'playlists-tile-slot'"
                      [attr.tabindex]="$first ? null : -1" [attr.aria-hidden]="$first ? null : 'true'" (click)="openAdd()">
                <span aria-hidden="true" class="flex size-[72px] items-center justify-center rounded-full border border-(--color-accent-3) text-4xl leading-none text-(--color-accent-3)"
                      [class.border-dashed]="!$first" [style.background]="$first ? 'rgb(var(--rgb-accent-3) / 0.14)' : 'rgb(var(--rgb-accent-3) / 0.05)'">+</span>
                @if ($first) {
                  <span class="mt-1.5 block text-[13px] font-bold leading-tight text-(--text-hi)">{{ 'playlists.tile.add' | translate }}</span>
                }
              </button>
            }
          </div>
          @if (adding()) {
            <div class="mt-3">
              <ng-container *ngTemplateOutlet="linkForm" />
              <div class="mt-1 flex items-center justify-between gap-3">
                <a routerLink="/playlists/new" [state]="{ compose: true }" class="flex min-h-11 items-center text-sm text-(--text-light) underline" data-testid="playlists-tile-compose">
                  {{ 'playlists.create.compose' | translate }}
                </a>
                <button type="button" class="flex min-h-11 items-center text-sm text-(--text-light) underline" data-testid="playlists-tile-cancel" [disabled]="busy()" (click)="closeAdd()">{{ 'playlists.tile.cancel' | translate }}</button>
              </div>
            </div>
          } @else {
            <p class="mt-2 flex min-h-11 items-center text-sm text-(--text-muted)">{{ 'playlists.tile.emptyBody' | translate }}</p>
          }
        } @else {
          <div class="flex items-center justify-between gap-2">
            <h2 class="slash-title font-(--font-display) text-[17px] font-extrabold text-(--text-hi)">{{ 'playlists.tile.titleMine' | translate }}</h2>
            <span class="flex min-w-0 items-center justify-end gap-2">
              @if (alerts().length > 0 && collapsed()) {
                <ng-container *ngTemplateOutlet="alertPill" />
              }
              @if (followed().length > 0) {
                <ng-container *ngTemplateOutlet="followIcon" />
              }
            </span>
          </div>
          <!-- La bande de pochettes : elle déborde jusqu'au bord de l'écran (le défilement garde la place des ronds ▶ et des pastilles). -->
          <div class="-mx-5 mt-2 flex snap-x scroll-px-5 gap-3.5 overflow-x-auto px-5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-testid="playlists-tile-recent">
            @for (playlist of recent(); track playlist.code) {
              <app-playlist-cover-card [title]="playlist.title" [coverUrl]="playlist.coverUrl" [state]="stateOf(playlist)"
                                       [fresh]="playlist.newTracks ?? null" (played)="replay(playlist)" />
            }
          </div>
          @if (adding()) {
            <div class="mt-2 border-t border-(--border-medium) pt-3">
              <ng-container *ngTemplateOutlet="linkForm" />
              <button type="button" class="mt-1 flex min-h-11 w-full items-center justify-center text-sm text-(--text-light) underline" data-testid="playlists-tile-cancel"
                      [disabled]="busy()" (click)="closeAdd()">{{ 'playlists.tile.cancel' | translate }}</button>
            </div>
          }
          <!-- La même ligne que celle des groupes : ajouter à gauche, tout voir à droite. -->
          <div class="mt-1 flex items-center justify-between gap-3">
            @if (!adding()) {
              <button type="button" class="flex min-h-11 items-center gap-2.5 text-[15px] font-bold text-(--text-muted) touch-manipulation" data-testid="playlists-tile-add" (click)="openAdd()">
                <span aria-hidden="true" class="flex size-[30px] shrink-0 items-center justify-center rounded-full border border-dashed border-(--color-accent-3) text-lg text-(--color-accent-3)">+</span>
                {{ 'playlists.tile.add' | translate }}
              </button>
            }
            <a routerLink="/playlists/new" class="ml-auto flex min-h-11 items-center gap-2 text-[15px] font-bold text-(--text-hi) touch-manipulation" data-testid="playlists-tile-all">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 6h11M10 12h11M10 18h11M4 5v3M3.5 12H5M3.5 18H5"/></svg>
              {{ 'playlists.tile.all' | translate: { count: all().length } }} <span aria-hidden="true">›</span>
            </a>
          </div>
        }
        @if (error(); as key) {
          @if (recent().length > 0 && !adding()) {
            <p class="mt-2 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
          }
        }
      </section>
    }

    <ng-template #alertBlock>
      <div class="mb-3 border-b border-(--border-medium) pb-1" data-testid="group-alert">
        <div class="flex items-center justify-between">
          <span class="text-xs font-semibold text-(--color-violet)">{{ 'playlists.groupAlert.label' | translate }}</span>
          <button type="button" class="flex size-11 items-center justify-center text-(--text-light)" [attr.aria-expanded]="true" [attr.aria-label]="'playlists.groupAlert.reduce' | translate" data-testid="group-alert-reduce" (click)="collapse()">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>
          </button>
        </div>
        @for (alert of alerts(); track alert.code) {
          <div class="flex items-center gap-3 py-2" data-testid="group-alert-row">
            <span class="flex shrink-0 items-center justify-center rounded-(--radius-button) text-lg font-bold" aria-hidden="true"
                  style="width:44px;height:44px;color:var(--color-violet);background:rgb(var(--rgb-violet) / 0.14);border:1px solid var(--color-violet);font-family:var(--font-display)">{{ initialOf(alert) }}</span>
            <span class="min-w-0 flex-1">
              <span class="line-clamp-2 break-words text-[15px] font-semibold leading-tight text-(--text-hi)" data-testid="group-alert-title">
                {{ (alert.creatorPseudo ? (alert.myScore === null ? 'playlists.groupAlert.one' : 'playlists.groupAlert.done') : (alert.myScore === null ? 'playlists.groupAlert.anon' : 'playlists.groupAlert.doneAnon')) | translate: { pseudo: alert.creatorPseudo } }}
              </span>
              <span class="block text-xs text-(--text-muted)" data-testid="group-alert-meta">
                @if (alert.myScore === null) {
                  {{ 'playlists.groupAlert.progress' | translate: { group: alert.groupName, played: alert.playedCount, total: alert.memberCount } }}
                } @else {
                  {{ 'playlists.groupAlert.doneMeta' | translate: { group: alert.groupName, rank: rankOf(alert), total: alert.memberCount } }}
                }
              </span>
            </span>
            @if (alert.myScore === null) {
              <a [routerLink]="['/p', alert.code]" class="alert-play flex shrink-0 items-center justify-center rounded-full" style="width:48px;height:48px;color:var(--text-on-orange);background:var(--fill-primary)"
                 [attr.aria-label]="'playlists.groupAlert.play' | translate: { title: alert.title }" data-testid="group-alert-play">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
              </a>
            } @else {
              <b class="shrink-0 font-(--font-score) text-lg tabular-nums text-(--color-accent-3)" data-testid="group-alert-score">{{ alert.myScore | appPoints }}</b>
            }
          </div>
        }
      </div>
    </ng-template>

    <!-- L'icône de suivi des défis de groupe : fixe, elle ouvre « Tes playlists » ; un point cyan et son nom disent qu'il y a du neuf (aucun mouvement : il est réservé à l'action, le bloc violet). -->
    <ng-template #followIcon>
      <a routerLink="/playlists/new" class="flex min-h-11 min-w-0 items-center gap-2" [attr.aria-label]="'playlists.follow.icon' | translate" [attr.title]="'playlists.follow.icon' | translate" data-testid="group-follow">
        @if (followNews()) {
          <span class="truncate text-xs font-semibold text-(--color-accent-2)" data-testid="group-follow-label">{{ 'playlists.follow.icon' | translate }}</span>
        }
        <span class="relative flex size-9 items-center justify-center rounded-full" style="color:var(--color-violet);border:1.5px solid var(--color-violet);background:rgb(var(--rgb-violet) / 0.14)">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M21 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/></svg>
          @if (followNews()) {
            <span class="absolute -right-0.5 -top-0.5 size-2.5 rounded-full" style="background:var(--color-accent-2);border:2px solid var(--bg-page)" data-testid="group-follow-dot"></span>
          }
        </span>
      </a>
    </ng-template>

    <ng-template #alertPill>
      <button type="button" class="flex min-h-11 min-w-0 max-w-[60%] items-center" [attr.aria-expanded]="false" [attr.aria-label]="'playlists.groupAlert.open' | translate" data-testid="group-alert-pill" (click)="expand()">
        <span class="inline-flex min-w-0 items-center gap-1.5 rounded-(--radius-button) px-3 py-1 text-xs font-semibold" style="color:var(--color-violet);border:1px solid var(--color-violet);background:rgb(var(--rgb-violet) / 0.14)">
          <span class="truncate">{{ pillKey() | translate: pillParams() }}</span>
          <svg class="shrink-0" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
        </span>
      </button>
    </ng-template>

    <ng-template #linkForm>
      <form class="flex flex-col gap-3" (submit)="$event.preventDefault(); create()">
        <input #linkField type="text" class="app-input w-full" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" data-testid="playlists-tile-input"
                         [attr.aria-label]="'playlists.create.label' | translate" [placeholder]="'playlists.create.placeholder' | translate" [attr.maxlength]="maxLength" [disabled]="busy()"
                         [attr.aria-invalid]="error() !== null ? 'true' : null" [value]="text()" (input)="text.set($any($event.target).value); error.set(null)" />
        @if (error(); as key) {
          <p class="-mt-1 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
        }
        @if (preparing(); as progress) {
          <app-prepare-progress [left]="progress.left" [total]="progress.total" />
        } @else if (text().trim() !== '' || busy()) {
          <button appButton type="submit" variant="accent" size="lg" [block]="true" [disabled]="busy()" data-testid="playlists-tile-submit">
            {{ (busy() ? 'playlists.create.submitting' : 'playlists.create.submit') | translate }}
          </button>
        }
      </form>
    </ng-template>
  `,
})
export class PlaylistsHomeEntryComponent {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);
  private readonly launcher = inject(PlaylistLauncher);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly language = inject(LanguageService);
  private readonly storage = inject(StoragePort);
  private readonly chrome = inject(ShellChromeStore);
  private readonly news = inject(GroupNews);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('linkField');

  protected readonly visible = computed(() => this.session.has(PLAYLISTS_TESTER_PERMISSION));
  protected readonly maxLength = PLAYLIST_INPUT_MAX;
  /** Les ronds à remplir de la tuile sans playlist, de plus en plus pâles. */
  protected readonly slots = [1, 0.75, 0.6, 0.45, 0.3];
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  /** La recherche des versions jouables (playlist sans assez de titres jouables), tant qu'elle court. */
  protected readonly preparing = computed(() => this.launcher.preparing());
  protected readonly error = signal<string | null>(null);
  /** Le champ du lien est ouvert (un toucher sur « Ajouter », ou sur un rond de la tuile sans playlist). */
  protected readonly adding = signal(false);
  /** Les playlists déjà collées, la plus récemment active d'abord (vide tant que la lecture n'a pas répondu, ou si elle échoue : le champ suffit). */
  protected readonly all = signal<readonly MyPlaylist[]>([]);
  protected readonly recent = computed(() => this.all().slice(0, HOME_RECENT_COUNT));
  /** Tous les défis de groupe du joueur, le plus récent d'abord : ouverts, envoyés par lui, terminés depuis moins de 7 jours (vide sans groupe, sans défi ou si la lecture échoue). */
  private readonly allAlerts = signal<readonly GroupAlert[]>([]);
  /** Le bloc violet : les défis reçus encore ouverts. */
  protected readonly alerts = computed(() => blockAlerts(this.allAlerts()));
  /** L'icône de suivi : il y a un défi à suivre (envoyé, joué ou terminé), et du neuf depuis la dernière visite de l'onglet. */
  protected readonly followed = computed(() => followedAlerts(this.allAlerts()));
  protected readonly followNews = computed(() => hasAnyNews(this.allAlerts(), this.news.seen()));
  private readonly collapsedCodes = signal<readonly string[]>((this.storage.get(GROUP_ALERT_COLLAPSED_KEY) ?? '').split(',').filter(code => code !== ''));
  protected readonly collapsed = computed(() => isCollapsed(this.alerts(), this.collapsedCodes()));
  private readonly pending = computed(() => pendingAlerts(this.alerts()));
  /** Le texte de la gélule d'un bloc réduit : « Léa te défie », « 2 défis de groupe », ou « Défi de groupe » quand tout est joué. */
  protected readonly pillKey = computed(() => {
    const pending = this.pending();
    if (pending.length === 0) return 'playlists.groupAlert.pillDone';
    if (pending.length > 1) return 'playlists.groupAlert.pillMany';
    return pending[0].creatorPseudo ? 'playlists.groupAlert.one' : 'playlists.groupAlert.anon';
  });
  protected readonly pillParams = computed(() => ({ count: this.pending().length, pseudo: this.pending()[0]?.creatorPseudo ?? '' }));
  /** La lecture de « Tes playlists » a répondu (réussie ou non) : avant, la tuile garde sa place, vide, pour que ce qui la suit ne saute pas quand elle arrive. */
  protected readonly loaded = signal(false);
  /** Le code de la ligne dont le tirage est en cours, et celles que la source a refusées pendant cette visite. */
  private readonly loadingCode = signal<string | null>(null);
  private readonly broken = signal<Record<string, PlaylistRowState>>({});

  constructor() {
    effect(() => {
      if (this.visible() && this.session.isLinked()) untracked(() => void this.load());
      // Pas de lecture à attendre (aucun compte lié) : le cadre vide ne reste jamais.
      else untracked(() => this.loaded.set(true));
    });
    // Le point violet de l'onglet Groupes : tant qu'un défi de groupe attend le joueur.
    effect(() => this.chrome.setGroupChallengePending(this.visible() && this.pending().length > 0));
    // Tant que le joueur est sur l'accueil, la tuile se relit toute seule : les playlists qu'il modifie chez Deezer y apparaissent (« +N nouveaux titres »), prêtes avant son ▶.
    startPlaylistsHeartbeat(() => {
      if (this.visible() && this.session.isLinked() && this.loadingCode() === null && !this.busy()) void this.load();
    });
  }

  /** « Ajouter » : le champ s'ouvre sur place et prend le focus (le presse-papiers n'est jamais lu : le téléphone le signale au joueur). */
  protected openAdd(): void {
    this.adding.set(true);
    afterNextRender(() => this.field()?.nativeElement.focus(), { injector: this.injector });
  }

  protected closeAdd(): void {
    this.adding.set(false);
    this.text.set('');
    this.error.set(null);
  }

  /** Réduit le bloc « Défi de groupe » en gélule (le navigateur s'en souvient, par code de défi). */
  protected collapse(): void {
    this.remember(withCollapsed(this.collapsedCodes(), this.alerts()));
  }

  /** Rouvre le bloc : les défis affichés ne sont plus réduits. */
  protected expand(): void {
    const shown = new Set(this.alerts().map(alert => alert.code));
    this.remember(this.collapsedCodes().filter(code => !shown.has(code)));
  }

  private remember(codes: readonly string[]): void {
    this.collapsedCodes.set(codes);
    this.storage.set(GROUP_ALERT_COLLAPSED_KEY, codes.join(','));
  }

  /** L'initiale de la pastille : celle du créateur, sinon celle du groupe. */
  protected initialOf(alert: GroupAlert): string {
    return (alert.creatorPseudo ?? alert.groupName).trim().charAt(0).toUpperCase();
  }

  protected rankOf(alert: GroupAlert): string {
    return formatOrdinal(alert.myRank ?? 1, this.language.current());
  }

  protected stateOf(playlist: MyPlaylist): PlaylistRowState {
    if (this.loadingCode() === playlist.code) return 'loading';
    return this.broken()[playlist.code] ?? (playlist.gone ? 'gone' : 'ready');
  }

  protected async create(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const result = await this.launcher.create(this.text());
    this.busy.set(false);
    switch (result.kind) {
      case 'started':
      case 'cancelled':
        break;
      case 'ready':
        // Un défi qui mérite un coup d'œil avant de jouer (petite playlist, ou très longue) : l'écran du défi prêt s'en charge.
        await this.router.navigate(['/playlists/new'], { state: { challenge: result.challenge } });
        break;
      default:
        this.error.set(launchMessageKey(result.kind));
    }
  }

  protected async replay(playlist: MyPlaylist): Promise<void> {
    if (this.loadingCode() !== null) return;
    this.loadingCode.set(playlist.code);
    this.error.set(null);
    try {
      const result = await this.launcher.replay(playlist.code);
      switch (result.kind) {
        case 'started':
        case 'cancelled':
          this.broken.update(({ [playlist.code]: _, ...rest }) => rest);
          break;
        case 'playlist_not_found':
          this.broken.update(b => ({ ...b, [playlist.code]: 'gone' }));
          break;
        case 'deezer_unavailable':
        case 'spotify_unavailable':
          this.broken.update(b => ({ ...b, [playlist.code]: 'down' }));
          break;
        default:
          this.error.set(launchMessageKey(result.kind));
      }
    } finally {
      this.loadingCode.set(null);
    }
  }

  private async load(): Promise<void> {
    const [view, alerts] = await Promise.all([this.api.mine(), this.api.groupChallenges()]);
    // Même règle que pour les playlists : une relecture qui échoue garde ce qui est affiché.
    if (alerts !== null || !this.loaded()) {
      this.allAlerts.set(alerts ?? []);
      if (alerts !== null) this.news.sync(alerts);
    }
    // Une relecture qui échoue (le battement) garde la liste affichée ; seule la première lecture retombe sur le champ.
    if (view !== null || !this.loaded()) this.all.set(view?.playlists ?? []);
    this.loaded.set(true);
  }
}

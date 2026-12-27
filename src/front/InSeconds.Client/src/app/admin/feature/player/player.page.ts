import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { LanguageService } from '../../../core/i18n/language.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { AdminPlayerModesStore } from '../../data-access/player-modes.store';
import { AdminPlayersStore } from '../../data-access/players.store';
import { ADMIN_PERMISSION, CONTRIBUTE_PERMISSION, RegisteredPlayer, TESTER_PERMISSION, hasPermission } from '../../domain/registered-player';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { CardFigure, FiguresCardComponent } from '../../ui/figures-card/figures-card.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { PlayerAccountComponent } from '../../ui/players/player-account/player-account.component';
import { PlayerContributionsComponent } from '../../ui/players/player-contributions/player-contributions.component';
import { PlayerHistoryComponent } from '../../ui/players/player-history/player-history.component';
import { PlayerLiveComponent } from '../../ui/players/player-live/player-live.component';
import { PermissionChange } from '../../ui/players/player-permissions/player-permissions.component';
import { PlayerPlaylistsComponent } from '../../ui/players/player-playlists/player-playlists.component';
import { injectDetailParam } from '../detail/detail-param';

/**
 * `/admin/joueurs/<id>` : tout ce que l'admin sait d'un compte, une carte de chiffres par sujet (le Défi du jour, les playlists, le Live s'il y a accès ou y a joué, ses contributions s'il a le droit de proposer), puis
 * son compte (droits, notifications, pseudo). « Détail » ouvre les lignes derrière les chiffres dans la feuille (`?detail=defi` : plein écran sur
 * téléphone, panneau à droite sur PC, Retour la ferme). Le store est celui de la liste : y revenir retrouve ses filtres.
 */
@Component({
  selector: 'app-admin-player-page',
  imports: [
    DatePipe, RouterLink, TranslatePipe, ErrorMessageComponent, AdminDetailComponent, AdminLoadErrorComponent, FiguresCardComponent, PlayerAccountComponent,
    PlayerContributionsComponent, PlayerHistoryComponent, PlayerLiveComponent, PlayerPlaylistsComponent,
  ],
  providers: [AdminPlayerModesStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="flex w-full min-w-0 max-w-2xl flex-col gap-4 lg:max-w-none" [style.padding-right]="wide() && heading() ? '27rem' : null" data-testid="admin-player-page">
      <a routerLink="/admin/joueurs" class="-mb-3 inline-flex min-h-11 items-center self-start text-sm text-(--color-accent-2) hover:underline" data-testid="back-to-players">‹ {{ 'admin.nav.players' | translate }}</a>
      @if (store.error(); as error) {
        <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
      } @else if (!store.isFulfilled()) {
        <p class="text-sm text-(--text-muted)" role="status" data-testid="player-loading">{{ 'admin.players.loading' | translate }}</p>
      } @else if (player(); as p) {
        <header class="min-w-0">
          <h1 class="flex min-w-0 flex-wrap items-center gap-x-2 text-2xl font-bold text-(--text-hi)">
            <span class="min-w-0 wrap-anywhere" data-testid="player-pseudo">{{ p.pseudo ?? '-' }}</span>
            @if (p.isAdmin) {
              <span class="rounded-full px-2 py-0.5 text-xs font-semibold" style="color:var(--color-violet);background:rgb(var(--rgb-violet) / 0.15)" data-testid="player-admin-badge">{{ 'admin.players.adminBadge' | translate }}</span>
            }
          </h1>
          <p class="text-sm text-(--text-muted)" data-testid="player-facts">
            {{ 'admin.players.createdLabel' | translate }} {{ p.createdAt | date: 'dd/MM/yyyy' }} ·
            @if (p.lastSeenAt; as seen) {
              @if (isToday(seen)) {
                {{ 'admin.players.seenToday' | translate: { time: (seen | date: 'HH:mm') } }}
              } @else {
                {{ 'admin.players.seenOn' | translate: { date: ('admin.players.lastSeenAt' | translate: { date: (seen | date: 'dd/MM/yyyy'), time: (seen | date: 'HH:mm') }) } }}
              }
            } @else {
              {{ 'admin.players.neverSeenYet' | translate }}
            }
          </p>
        </header>

        <div class="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] items-start gap-4">
          <app-figures-card data-testid="card-daily" titleKey="admin.players.daily" [figures]="dailyFigures()" [lang]="language.current()" [open]="detail.value() === 'defi'" (opened)="detail.open('defi')" />
          <app-figures-card data-testid="card-playlists" titleKey="admin.players.playlists.title" [figures]="playlistFigures()" [lang]="language.current()" [detail]="hasPlaylists()"
            [errorKey]="modes.playlistsStatus() === 'error' ? 'admin.players.playlists.error' : null" [open]="detail.value() === 'playlists' && hasPlaylists()" (opened)="detail.open('playlists')" />
          @if (showsLive()) {
            <app-figures-card data-testid="card-live" titleKey="admin.players.live.title" [figures]="liveFigures()" [lang]="language.current()" [detail]="hasLive()"
              [errorKey]="modes.liveStatus() === 'error' ? 'admin.players.live.error' : null" [open]="detail.value() === 'live' && hasLive()" (opened)="detail.open('live')" />
          }
          @if (contributes()) {
            <app-figures-card data-testid="card-contributions" titleKey="admin.players.contributions.title" [figures]="contributionFigures()" [lang]="language.current()"
              [errorKey]="contribution()?.contributor === null && contribution()?.status === 'error' ? 'admin.players.contributions.error' : null"
              [open]="detail.value() === 'contributions'" (opened)="detail.open('contributions')" />
          }
          <app-player-account [player]="p" [definitions]="store.definitions()" [pendingKeys]="pendingKeys(p.id)" [lockedKeys]="lockedKeys(p)"
            [pseudoPending]="store.pseudoResetPending().includes(p.id)" [pseudoErrorKey]="pseudoErrorKey()"
            [notificationPending]="notificationAction(p.id)?.pending ?? false" [notificationResults]="notificationAction(p.id)?.results ?? null"
            (notificationTested)="store.testNotification(p.id)" (notificationResetAsked)="resetNotifications(p)"
            (permissionToggled)="changePermission(p, $event)" (pseudoResetConfirmed)="store.resetPseudo(p.id)">
            @if (notificationAction(p.id)?.error; as notificationError) {
              <app-error-message [messageKey]="messageKey(notificationError.code)" [traceId]="notificationError.traceId" />
            }
            @if (store.permissionError(); as permissionError) {
              <div data-testid="permission-error">
                <app-error-message [messageKey]="messageKey(permissionError.code)" [traceId]="permissionError.traceId" />
              </div>
            }
          </app-player-account>
        </div>
      } @else if (checkedId() !== id()) {
        <p class="text-sm text-(--text-muted)" role="status" data-testid="player-loading">{{ 'admin.players.loading' | translate }}</p>
      } @else {
        <p class="text-sm text-(--text-muted)" role="status" data-testid="player-unknown">{{ 'admin.players.unknown' | translate }}</p>
      }
    </section>

    @if (heading(); as title) {
      <app-admin-detail [heading]="title" [mode]="wide() ? 'panel' : 'modal'" (closed)="detail.close()">
        @if (detail.value() === 'defi') {
          <app-player-history data-testid="player-history" [games]="store.selectedHistory()?.games ?? null" [status]="store.selectedHistory()?.status ?? 'loading'" />
        } @else if (detail.value() === 'playlists') {
          <app-player-playlists data-testid="player-playlists" [playlists]="modes.playlists()" [lang]="language.current()" />
        } @else if (detail.value() === 'live') {
          <app-player-live data-testid="player-live" [live]="modes.live()" [lang]="language.current()" />
        } @else {
          <app-player-contributions [contributor]="contribution()?.contributor ?? null" [status]="contribution()?.status ?? 'loading'" />
        }
      </app-admin-detail>
    }
  `,
})
export class PlayerPage {
  protected readonly store = inject(AdminPlayersStore);
  protected readonly modes = inject(AdminPlayerModesStore);
  protected readonly language = inject(LanguageService);
  protected readonly wide = inject(WIDE_SCREEN);
  protected readonly messageKey = errorMessageKey;
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  /** Le compte de l'adresse : la recherche globale peut mener d'un joueur à l'autre sans quitter la page. */
  protected readonly id = toSignal(this.route.paramMap.pipe(map(params => params.get('id'))), { initialValue: this.route.snapshot.paramMap.get('id') });
  /** Les lignes derrière une carte (`?detail=defi`, `playlists`, `live` ou `contributions`), Retour les referme. */
  protected readonly detail = injectDetailParam('detail');
  /** Le dernier compte cherché dans une liste relue exprès : avant elle, un compte absent est peut-être tout neuf, pas effacé. */
  protected readonly checkedId = signal<string | null>(null);
  protected readonly player = computed(() => this.store.players().find(p => p.id === this.id()) ?? null);
  protected readonly contributes = computed(() => {
    const player = this.player();
    return player !== null && hasPermission(player, CONTRIBUTE_PERMISSION);
  });
  /** Le compte dont la fiche de contributeur est à lire, sinon `null` ; ne change que d'un compte à l'autre, ou quand le droit vient d'être donné. */
  private readonly contributionTarget = computed(() => (this.contributes() ? this.id() : null));
  protected readonly contribution = this.store.selectedContribution;

  protected readonly dailyFigures = computed<readonly CardFigure[]>(() => {
    const p = this.player();
    const streak = p?.streakProtected
      ? { labelKey: 'admin.players.figures.streakProtected', color: 'var(--color-accent-2)' }
      : { labelKey: 'admin.players.figures.streak', color: p?.currentStreak ? 'var(--color-accent-3)' : undefined };
    return [
      { id: 'games', value: p?.gamesPlayed ?? null, labelKey: 'admin.players.figures.games' },
      { id: 'streak', value: p?.currentStreak ?? null, ...streak },
      { id: 'freezes', value: p?.streakFreezes ?? null, labelKey: 'admin.players.figures.freezes', color: p?.streakFreezes ? 'var(--color-accent-2)' : undefined },
    ];
  });

  protected readonly playlistFigures = computed<readonly CardFigure[]>(() => {
    const p = this.modes.playlists();
    return [
      { id: 'created', value: p?.created ?? null, labelKey: 'admin.players.figures.created' },
      { id: 'playlist-games', value: p?.games ?? null, labelKey: 'admin.players.figures.games' },
      { id: 'at-others', value: p?.atOthers ?? null, labelKey: 'admin.players.figures.atOthers' },
    ];
  });

  /** Sans défi ni partie, il n'y a pas de détail à ouvrir. */
  protected readonly hasPlaylists = computed(() => {
    const p = this.modes.playlists();
    return p !== null && p.created + p.games > 0;
  });

  protected readonly liveFigures = computed<readonly CardFigure[]>(() => {
    const live = this.modes.live();
    return [
      { id: 'live-games', value: live?.games ?? null, labelKey: 'admin.players.figures.liveGames' },
      { id: 'live-record', value: live?.record ?? null, labelKey: 'admin.players.figures.record' },
      { id: 'live-days', value: live?.activeDays ?? null, labelKey: 'admin.players.figures.activeDays' },
    ];
  });

  protected readonly hasLive = computed(() => (this.modes.live()?.games ?? 0) > 0);

  /** Le Live est en test : la carte n'est là que pour qui y a accès, ou y a joué ; un échec de lecture se dit toujours. */
  protected readonly showsLive = computed(() => {
    const player = this.player();
    return this.modes.liveStatus() === 'error' || this.hasLive() || this.modes.live()?.record != null || (player !== null && hasPermission(player, TESTER_PERMISSION));
  });

  protected readonly contributionFigures = computed<readonly CardFigure[]>(() => {
    const c = this.contribution()?.contributor;
    return [
      { id: 'proposed', value: c?.proposed ?? null, labelKey: 'admin.players.figures.proposed' },
      { id: 'added', value: c?.added ?? null, labelKey: 'admin.players.figures.added', color: c?.added ? 'var(--color-success)' : undefined },
      { id: 'voted', value: c?.voted ?? null, labelKey: 'admin.players.figures.voted' },
    ];
  });

  /** Les détails que ce compte a, par valeur de l'adresse. */
  private readonly detailTitles = computed<Readonly<Record<string, string>>>(() => ({
    defi: 'admin.players.daily',
    ...(this.hasPlaylists() ? { playlists: 'admin.players.playlists.title' } : {}),
    ...(this.hasLive() ? { live: 'admin.players.live.title' } : {}),
    ...(this.contributes() ? { contributions: 'admin.players.contributions.title' } : {}),
  }));

  /** Le titre de la feuille ouverte, `null` quand elle est fermée (ou que l'adresse demande un détail que ce compte n'a pas). */
  protected readonly heading = computed(() => {
    const player = this.player();
    const titleKey = this.detailTitles()[this.detail.value() ?? ''] ?? null;
    this.language.current();
    return player && titleKey ? `${this.translate.instant(titleKey)} · ${player.pseudo ?? '-'}` : null;
  });

  constructor() {
    effect(() => {
      const id = this.id();
      untracked(() => {
        void this.store.show(id);
        void this.modes.show(id);
        void this.store.open().then(() => this.checkedId.set(id));
      });
    });
    effect(() => {
      const id = this.contributionTarget();
      if (id !== null) untracked(() => void this.store.loadContributions(id));
    });
    // La page quittée, le compte se referme : le rouvrir relit son historique.
    inject(DestroyRef).onDestroy(() => void this.store.show(null));
  }

  /** L'instant est du jour même, à l'heure du navigateur. */
  protected isToday(instant: string): boolean {
    return new Date(instant).toDateString() === new Date().toDateString();
  }

  /** Le dernier admin ne peut pas perdre son droit : le serveur le refuse (409), l'écran le dit d'avance. */
  protected lockedKeys(player: RegisteredPlayer): readonly string[] {
    const admins = this.store.players().filter(p => p.isAdmin).length;
    return player.isAdmin && admins <= 1 ? [ADMIN_PERMISSION] : [];
  }

  /** Les clés des droits de ce compte dont l'API n'a pas encore répondu. */
  protected pendingKeys(playerId: string): readonly string[] {
    const prefix = `${playerId}|`;
    return this.store.permissionPending().filter(id => id.startsWith(prefix)).map(id => id.slice(prefix.length));
  }

  /**
   * Donne ou retire un droit. Un droit « sensible » (celui qui ouvre ou ferme une porte importante) passe par une confirmation, la même
   * fenêtre que partout dans l'app ; rien n'est demandé pour les autres.
   */
  protected async changePermission(player: RegisteredPlayer, change: PermissionChange): Promise<void> {
    if (this.store.definitions().find(d => d.key === change.key)?.sensitive) {
      const params = { pseudo: player.pseudo ?? '-', permission: this.translate.instant(`admin.permissions.${change.key}.label`) };
      const scope = change.enabled ? 'admin.players.permissionGrant' : 'admin.players.permissionRevoke';
      const confirmed = await this.modal.confirm({
        title: this.translate.instant(`${scope}Title`),
        body: this.translate.instant(`${scope}Body`, params),
        confirmLabel: this.translate.instant(`${scope}Yes`),
        cancelLabel: this.translate.instant('admin.players.permissionCancel'),
        tone: change.enabled ? 'default' : 'danger',
      });
      if (!confirmed) return;
    }
    await this.store.setPermission(player.id, change.key, change.enabled);
  }

  /** La dernière action sur les notifications, si elle concerne ce compte. */
  protected notificationAction(playerId: string) {
    const action = this.store.notificationAction();
    return action?.playerId === playerId ? action : null;
  }

  protected async resetNotifications(player: RegisteredPlayer): Promise<void> {
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('admin.players.notificationResetTitle'),
      body: this.translate.instant('admin.players.notificationResetBody', { pseudo: player.pseudo ?? '-' }),
      confirmLabel: this.translate.instant('admin.players.notificationResetYes'),
      cancelLabel: this.translate.instant('admin.players.permissionCancel'),
      tone: 'danger',
    });
    if (confirmed) await this.store.resetNotifications(player.id);
  }

  /** La clé de traduction du dernier refus d'une remise à zéro de pseudo (un seul compte est ouvert à la fois), sinon `null`. */
  protected pseudoErrorKey(): string | null {
    const error = this.store.pseudoResetError();
    return error ? errorMessageKey(error.code) : null;
  }
}

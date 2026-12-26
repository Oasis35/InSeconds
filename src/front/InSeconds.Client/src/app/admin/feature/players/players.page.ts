import { ChangeDetectionStrategy, Component, computed, effect, inject, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { AdminPlayersStore } from '../../data-access/players.store';
import { ADMIN_PERMISSION, CONTRIBUTE_PERMISSION, RegisteredPlayer, StreakBucketKey, hasPermission } from '../../domain/registered-player';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { AdminEmptyStateComponent } from '../../ui/load-state/admin-empty-state.component';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { PermissionChange } from '../../ui/players/player-permissions/player-permissions.component';
import { PlayerCardComponent } from '../../ui/players/player-card/player-card.component';
import { PlayerDetailComponent } from '../../ui/players/player-detail/player-detail.component';
import { PlayerRowComponent } from '../../ui/players/player-row/player-row.component';
import { PlayersFiltersComponent } from '../../ui/players/players-filters/players-filters.component';
import { PlayersLoyaltyComponent } from '../../ui/players/players-loyalty/players-loyalty.component';
import { injectDetailParam } from '../detail/detail-param';

const STREAK_BUCKETS: ReadonlySet<string> = new Set(['oneDay', 'short', 'long']);

/**
 * `/admin/joueurs` : les comptes inscrits, les plus récemment vus d'abord (ou les derniers inscrits, au choix), avec un filtre texte et des
 * pastilles-compteurs qui sont des filtres (récents, testeurs, contributeurs, séries). Choisir un compte ouvre sa feuille de détail (`?joueur=<id>` : plein
 * écran sur téléphone, panneau à droite sur PC) : ce qu'on sait de lui, ses droits en interrupteurs (un droit sensible demande une confirmation),
 * ses contributions s'il peut proposer des morceaux, la remise à zéro de son pseudo et l'historique des 30 derniers jours. Sur PC, un tableau ; sur téléphone, une carte par compte.
 * La liste n'est lue qu'à l'ouverture de la page (la page n'existe qu'alors) ; un échec de lecture se réessaie sur place.
 */
@Component({
  selector: 'app-admin-players-page',
  imports: [
    TranslatePipe, ErrorMessageComponent, AdminDetailComponent, AdminEmptyStateComponent, AdminLoadErrorComponent, PlayerRowComponent, PlayerCardComponent,
    PlayerDetailComponent, PlayersFiltersComponent, PlayersLoyaltyComponent,
  ],
  providers: [AdminPlayersStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <h1 class="sr-only">{{ 'admin.nav.players' | translate }}</h1>
    <section class="flex flex-col gap-4 w-full max-w-2xl lg:max-w-none" [style.padding-right]="wide() && selected() ? '27rem' : null" data-testid="admin-players-page">
      @if (store.isFulfilled() && store.players().length > 0) {
        <app-players-loyalty [streaks]="store.streaks()" [nextDayReturnRate]="store.nextDayReturnRate()" [activeBucket]="activeBucket()"
          (bucketChange)="store.toggleCountFilter($event)" (cleared)="store.clearCountFilter()" />
      }
      <div class="rounded-xl flex flex-col overflow-hidden bg-(--bg-surface)">
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 class="text-sm font-semibold text-(--text-muted)">{{ 'admin.players.title' | translate }}</h2>
          <label for="players-filter-text" class="sr-only">{{ 'admin.players.filterPlaceholder' | translate }}</label>
          <input id="players-filter-text" type="search"
            [value]="store.filter()"
            (input)="store.setFilter($any($event.target).value)"
            [placeholder]="'admin.players.filterPlaceholder' | translate"
            class="app-input w-full sm:w-56 px-3 py-2 rounded-lg text-sm outline-none" />
        </div>

        @if (store.isFulfilled() && store.players().length > 0) {
          <app-players-filters class="px-4 pb-3" [totalCount]="store.players().length" [recentCount]="store.recentCount()" [testerCount]="store.testerCount()" [contributorCount]="store.contributorCount()" [notifiedCount]="store.notifiedCount()"
            [active]="store.countFilter()"
            [sort]="store.sort()" (toggled)="store.toggleCountFilter($event)" (cleared)="store.clearCountFilter()" (sortToggled)="store.toggleCreatedSort()" />
        }

        @if (store.error(); as error) {
          <div class="px-4 pb-4">
            <app-admin-load-error [messageKey]="messageKey(error.code)" [traceId]="error.traceId" (retry)="store.load()" />
          </div>
        } @else if (!store.isFulfilled()) {
          <p class="text-sm px-4 pb-4 text-(--text-muted)" role="status" data-testid="players-loading">{{ 'admin.players.loading' | translate }}</p>
        } @else if (store.players().length === 0) {
          <app-admin-empty-state messageKey="admin.players.empty" />
        } @else if (store.filteredPlayers().length === 0) {
          <app-admin-empty-state messageKey="admin.players.noMatch" actionKey="admin.common.clearFilters" (action)="store.clearFilters()" />
        } @else if (!wide()) {
          <ul class="flex flex-col">
            @for (player of store.filteredPlayers(); track player.id) {
              <li appPlayerCard [player]="player" [open]="selected()?.id === player.id" (opened)="detail.open(player.id)"></li>
            }
          </ul>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="text-left text-xs" style="border-bottom:1px solid var(--border-medium);color:var(--text-muted)">
                  <th class="px-4 py-2.5">{{ 'admin.players.colPseudo' | translate }}</th>
                  <th class="px-3 py-2.5">{{ 'admin.players.colEmail' | translate }}</th>
                  <th class="p-0 whitespace-nowrap" [attr.aria-sort]="store.sort() === 'created' ? 'descending' : 'none'">
                    <button type="button" data-testid="sort-created-column" (click)="store.toggleCreatedSort()"
                      class="w-full px-3 py-2.5 cursor-pointer select-none bg-transparent border-0 text-inherit inline-flex items-center gap-1">
                      {{ 'admin.players.colCreated' | translate }}
                      @if (store.sort() === 'created') { <span class="text-xs" aria-hidden="true">▼</span> }
                    </button>
                  </th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colGames' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colStreak' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colFreezes' | translate }}</th>
                  <th class="px-3 py-2.5">{{ 'admin.players.colPermissions' | translate }}</th>
                  <th class="px-3 py-2.5 whitespace-nowrap">{{ 'admin.players.colLastSeen' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (player of store.filteredPlayers(); track player.id) {
                  <tr appPlayerRow [player]="player" [open]="selected()?.id === player.id" (opened)="detail.open(player.id)"></tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </section>

    @if (selected(); as player) {
      <app-admin-detail [heading]="player.pseudo ?? '-'" [mode]="wide() ? 'panel' : 'modal'" (closed)="detail.close()">
        @if (notificationAction(player.id)?.error; as notificationError) {
          <app-error-message [messageKey]="messageKey(notificationError.code)" [traceId]="notificationError.traceId" />
        }
        @if (store.permissionError(); as permissionError) {
          <div data-testid="permission-error">
            <app-error-message [messageKey]="messageKey(permissionError.code)" [traceId]="permissionError.traceId" />
          </div>
        }
        <app-player-detail [player]="player" [definitions]="store.definitions()" [pendingKeys]="pendingKeys(player.id)" [lockedKeys]="lockedKeys(player)"
          [contributes]="contributes(player)" [contribution]="store.selectedContribution()?.contributor ?? null" [contributionStatus]="store.selectedContribution()?.status ?? 'loading'"
          [history]="store.selectedHistory()?.games ?? null" [historyStatus]="store.selectedHistory()?.status ?? 'loading'"
          [pseudoPending]="store.pseudoResetPending().includes(player.id)" [pseudoErrorKey]="pseudoErrorKey()"
          [notificationPending]="notificationAction(player.id)?.pending ?? false" [notificationResults]="notificationAction(player.id)?.results ?? null"
          (notificationTested)="store.testNotification(player.id)" (notificationResetAsked)="resetNotifications(player)"
          (permissionToggled)="changePermission(player, $event)" (pseudoResetConfirmed)="store.resetPseudo(player.id)" />
      </app-admin-detail>
    }
  `,
})
export class PlayersPage {
  protected readonly store = inject(AdminPlayersStore);
  protected readonly messageKey = errorMessageKey;
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  /** PC : le tableau et le panneau ; téléphone : les cartes et la feuille plein écran. */
  protected readonly wide = inject(WIDE_SCREEN);
  /** La feuille de détail d'un compte : son identifiant dans l'adresse (`?joueur=…`), Retour la ferme. */
  protected readonly detail = injectDetailParam('joueur');
  protected readonly selected = computed(() => {
    const id = this.detail.value();
    return id === null ? null : (this.store.players().find(p => p.id === id) ?? null);
  });
  /** Le compte ouvert qui a le droit de proposer (sa fiche de contributeur est à lire), sinon `null` ; ne change que d'un compte à l'autre. */
  private readonly contributionTarget = computed(() => {
    const player = this.selected();
    return player && hasPermission(player, CONTRIBUTE_PERMISSION) ? player.id : null;
  });
  /** La tranche de séries posée par le filtre en cours, pour le bloc des séries ; `null` si le filtre est autre. */
  protected readonly activeBucket = computed(() => {
    const filter = this.store.countFilter();
    return filter !== null && STREAK_BUCKETS.has(filter) ? (filter as StreakBucketKey) : null;
  });

  constructor() {
    // L'historique se lit pour le compte de l'adresse ; la feuille fermée (ou un lien périmé) le remet à zéro.
    effect(() => {
      const id = this.detail.value();
      untracked(() => void this.store.show(id));
    });
    // La fiche de contributeur se lit pour le compte ouvert qui a le droit de proposer (aussi quand on vient de le lui donner).
    effect(() => {
      const id = this.contributionTarget();
      if (id !== null) untracked(() => void this.store.loadContributions(id));
    });
    // Un compte de l'adresse que la liste ne connaît pas (effacé, lien périmé) : la feuille se referme.
    effect(() => {
      if (this.store.isFulfilled() && this.detail.value() !== null && this.selected() === null) untracked(() => this.detail.close());
    });

    void this.store.load();
  }

  protected contributes(player: RegisteredPlayer): boolean {
    return hasPermission(player, CONTRIBUTE_PERMISSION);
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

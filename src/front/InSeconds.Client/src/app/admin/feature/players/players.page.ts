import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { AdminPlayersStore } from '../../data-access/players.store';
import { ADMIN_PERMISSION, RegisteredPlayer } from '../../domain/registered-player';
import { PermissionChange, PlayerPermissionsComponent } from '../../ui/players/player-permissions/player-permissions.component';
import { PlayerCardComponent } from '../../ui/players/player-card/player-card.component';
import { PlayerPseudoResetComponent } from '../../ui/players/player-pseudo-reset/player-pseudo-reset.component';
import { PlayerHistoryComponent } from '../../ui/players/player-history/player-history.component';
import { PlayersLoyaltyComponent } from '../../ui/players/players-loyalty/players-loyalty.component';
import { PlayerRowComponent } from '../../ui/players/player-row/player-row.component';

/**
 * `/admin/joueurs` : en haut, les séries en cours et la part des joueurs revenus le lendemain ; puis les comptes inscrits, les plus
 * récemment vus d'abord, avec un filtre texte et,
 * sous chaque ligne dépliée (une seule à la fois), l'historique des 30 derniers jours. Une colonne « Run » donne
 * les droits du compte en pastilles ; dans la zone dépliée, un interrupteur par droit (option B : un droit sensible demande une confirmation).
 * Sur PC, un tableau élargi ; sur téléphone, une carte par compte (pseudo, série, gels, parties, dernière visite, droits).
 * La liste n'est lue qu'à l'ouverture de l'onglet (la page n'existe qu'alors).
 */
@Component({
  selector: 'app-admin-players-page',
  imports: [TranslatePipe, ErrorMessageComponent, PlayerRowComponent, PlayerCardComponent, PlayerHistoryComponent, PlayerPseudoResetComponent, PlayerPermissionsComponent, PlayersLoyaltyComponent],
  providers: [AdminPlayersStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full min-w-0 justify-center' },
  template: `
    <section class="flex flex-col gap-4 w-full max-w-2xl lg:max-w-none" data-testid="admin-players-page">
      @if (store.isFulfilled() && store.players().length > 0) {
        <app-players-loyalty [streaks]="store.streaks()" [nextDayReturnRate]="store.nextDayReturnRate()" [activeBucket]="store.streakFilter()"
          (bucketChange)="store.toggleStreakFilter($event)" (cleared)="store.clearStreakFilter()" />
      }
      <div class="rounded-xl flex flex-col overflow-hidden" style="background:var(--bg-surface)">
        <div class="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 class="text-sm font-semibold uppercase tracking-wide" style="color:var(--text-muted)">
            {{ 'admin.players.title' | translate: { count: store.players().length } }}
          </h2>
          <label for="players-filter-text" class="sr-only">{{ 'admin.players.filterPlaceholder' | translate }}</label>
          <input id="players-filter-text" type="search"
            [value]="store.filter()"
            (input)="store.setFilter($any($event.target).value)"
            [placeholder]="'admin.players.filterPlaceholder' | translate"
            class="w-full sm:w-56 px-3 py-2 rounded-lg text-sm outline-none"
            style="background:var(--bg-inactive);color:var(--text-hi);border:1px solid var(--border-medium)" />
        </div>

        @if (store.permissionError(); as permissionError) {
          <div class="px-4 pb-4" data-testid="permission-error">
            <app-error-message [messageKey]="messageKey(permissionError.code)" [traceId]="permissionError.traceId" />
          </div>
        }

        @if (store.error(); as error) {
          <div class="px-4 pb-4">
            <app-error-message [messageKey]="messageKey(error.code)" [traceId]="error.traceId" />
          </div>
        } @else if (!store.isFulfilled()) {
          <p class="text-sm px-4 pb-4" style="color:var(--text-muted)">{{ 'admin.players.loading' | translate }}</p>
        } @else if (store.players().length === 0) {
          <p class="text-sm px-4 pb-4" style="color:var(--text-muted)">{{ 'admin.players.empty' | translate }}</p>
        } @else if (store.filteredPlayers().length === 0) {
          <p class="text-sm px-4 pb-4" style="color:var(--text-muted)">{{ 'admin.players.noMatch' | translate }}</p>
        } @else if (!wide()) {
          <ul class="flex flex-col">
            @for (player of store.filteredPlayers(); track player.id) {
              @let expanded = store.expandedId() === player.id;
              <li appPlayerCard [player]="player" [expanded]="expanded" (toggled)="store.toggle(player.id)">
                @if (expanded && store.expandedHistory(); as history) {
                  <div class="mt-2" data-testid="player-history" [id]="'player-history-' + player.id">
                    <app-player-permissions class="mb-3" [definitions]="store.definitions()" [grantedKeys]="player.permissions"
                      [pendingKeys]="pendingKeys(player.id)" [lockedKeys]="lockedKeys(player)" (toggled)="changePermission(player, $event)" />
                    <app-player-pseudo-reset class="mb-2" [pending]="store.pseudoResetPending().includes(player.id)" [errorKey]="pseudoErrorKey()"
                      (confirmed)="store.resetPseudo(player.id)" />
                    <app-player-history [games]="history.games" [status]="history.status" />
                  </div>
                }
              </li>
            }
          </ul>
        } @else {
          <div class="overflow-x-auto">
            <table class="w-full text-sm">
              <thead>
                <tr class="text-left text-xs uppercase tracking-wide" style="border-bottom:1px solid var(--border-medium);color:var(--text-muted)">
                  <th class="px-4 py-2.5">{{ 'admin.players.colPseudo' | translate }}</th>
                  <th class="px-3 py-2.5">{{ 'admin.players.colEmail' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colGames' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colStreak' | translate }}</th>
                  <th class="px-3 py-2.5 text-right">{{ 'admin.players.colFreezes' | translate }}</th>
                  <th class="px-3 py-2.5">{{ 'admin.players.colPermissions' | translate }}</th>
                  <th class="px-3 py-2.5 whitespace-nowrap">{{ 'admin.players.colLastSeen' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (player of store.filteredPlayers(); track player.id) {
                  @let expanded = store.expandedId() === player.id;
                  <tr appPlayerRow [player]="player" [expanded]="expanded" (toggled)="store.toggle(player.id)"></tr>
                  @if (expanded && store.expandedHistory(); as history) {
                    <tr data-testid="player-history" [id]="'player-history-' + player.id"
                      style="border-bottom:1px solid var(--border-subtle);background:var(--bg-inactive)">
                      <td colspan="7" class="px-4 pb-3 pt-1">
                        <app-player-permissions class="mb-3" [definitions]="store.definitions()" [grantedKeys]="player.permissions"
                          [pendingKeys]="pendingKeys(player.id)" [lockedKeys]="lockedKeys(player)" (toggled)="changePermission(player, $event)" />
                        <app-player-pseudo-reset class="mb-2" [pending]="store.pseudoResetPending().includes(player.id)" [errorKey]="pseudoErrorKey()"
                          (confirmed)="store.resetPseudo(player.id)" />
                        <app-player-history [games]="history.games" [status]="history.status" />
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </section>
  `,
})
export class PlayersPage {
  protected readonly store = inject(AdminPlayersStore);
  protected readonly messageKey = errorMessageKey;
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  /** PC : le tableau ; téléphone : les cartes. */
  protected readonly wide = inject(WIDE_SCREEN);

  constructor() {
    void this.store.load();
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

  /** La clé de traduction du dernier refus d'une remise à zéro de pseudo (une seule ligne est dépliée à la fois), sinon `null`. */
  protected pseudoErrorKey(): string | null {
    const error = this.store.pseudoResetError();
    return error ? errorMessageKey(error.code) : null;
  }
}

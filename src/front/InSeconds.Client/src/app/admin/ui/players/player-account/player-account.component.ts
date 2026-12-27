import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { NotificationTestResult, PermissionDefinition, RegisteredPlayer } from '../../../domain/registered-player';
import { PermissionChange, PlayerPermissionsComponent } from '../player-permissions/player-permissions.component';
import { PlayerNotificationsComponent } from '../player-notifications/player-notifications.component';
import { PlayerPseudoResetComponent } from '../player-pseudo-reset/player-pseudo-reset.component';

/**
 * La carte « Compte » de la page d'un joueur : ses droits en interrupteurs (le seul admin n'a pas le sien retirable, et le dit), ses notifications s'il en
 * reçoit, la remise à zéro du pseudo. Jamais l'email : il reste masqué dans le tableau du PC. Le contenu projeté (un refus de l'API) se
 * place en tête, près des boutons. Le composant n'appelle rien : il émet, la page décide.
 */
@Component({
  selector: 'app-player-account',
  imports: [TranslatePipe, PlayerPermissionsComponent, PlayerPseudoResetComponent, PlayerNotificationsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col gap-4 rounded-(--radius-card) border border-(--border-medium) bg-(--bg-surface) p-4', 'data-testid': 'player-account' },
  template: `
    <h2 class="text-sm font-semibold text-(--text-hi)">{{ 'admin.players.account' | translate }}</h2>
    <ng-content />

    @if (player().isAdmin) {
      <p class="text-xs text-(--text-muted)" data-testid="player-admin-note">{{ 'admin.players.adminNote' | translate }}</p>
    }

    <app-player-permissions [definitions]="definitions()" [grantedKeys]="player().permissions" [pendingKeys]="pendingKeys()" [lockedKeys]="lockedKeys()"
      (toggled)="permissionToggled.emit($event)" />

    @if (player().notifications || notificationResults()) {
      <app-player-notifications data-testid="player-notifications" [devices]="player().notifications?.devices ?? []" [pending]="notificationPending()"
        [results]="notificationResults()" (tested)="notificationTested.emit()" (resetAsked)="notificationResetAsked.emit()" />
    }

    <app-player-pseudo-reset [pending]="pseudoPending()" [errorKey]="pseudoErrorKey()" (confirmed)="pseudoResetConfirmed.emit()" />
  `,
})
export class PlayerAccountComponent {
  readonly player = input.required<RegisteredPlayer>();
  /** Les droits que l'écran connaît. */
  readonly definitions = input.required<readonly PermissionDefinition[]>();
  /** Les clés des droits de ce compte dont l'API n'a pas encore répondu. */
  readonly pendingKeys = input<readonly string[]>([]);
  /** Les clés qu'on ne peut pas retirer à ce compte (le dernier admin). */
  readonly lockedKeys = input<readonly string[]>([]);
  readonly pseudoPending = input(false);
  /** La clé de traduction du refus de la dernière remise à zéro, sinon `null`. */
  readonly pseudoErrorKey = input<string | null>(null);
  readonly notificationPending = input(false);
  readonly notificationResults = input<readonly NotificationTestResult[] | null>(null);

  readonly permissionToggled = output<PermissionChange>();
  readonly notificationTested = output();
  readonly notificationResetAsked = output();
  readonly pseudoResetConfirmed = output();
}

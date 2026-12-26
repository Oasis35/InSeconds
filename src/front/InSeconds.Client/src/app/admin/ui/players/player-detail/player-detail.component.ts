import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Contributor } from '../../../domain/contributions';
import { NotificationTestResult, PermissionDefinition, PlayerGame, RegisteredPlayer } from '../../../domain/registered-player';
import { PermissionChange, PlayerPermissionsComponent } from '../player-permissions/player-permissions.component';
import { PlayerContributionsComponent } from '../player-contributions/player-contributions.component';
import { PlayerHistoryComponent } from '../player-history/player-history.component';
import { PlayerIconComponent } from '../player-icon/player-icon.component';
import { PlayerNotificationsComponent } from '../player-notifications/player-notifications.component';
import { PlayerPseudoResetComponent } from '../player-pseudo-reset/player-pseudo-reset.component';

/**
 * Le contenu de la feuille de détail d'un compte (le contenant est `AdminDetailComponent`) : ce qu'on sait du compte (inscription, dernière visite,
 * parties, série, gels, badge Admin), ses droits en interrupteurs (le seul admin n'a pas le sien retirable, et le dit), ses contributions (un compte qui a le droit
 * de proposer), la remise à zéro du pseudo
 * puis l'historique des 30 derniers jours. Jamais l'email : il reste masqué dans le tableau du PC. Le composant n'appelle rien : il émet, la page décide.
 */
@Component({
  selector: 'app-player-detail',
  imports: [DatePipe, TranslatePipe, PlayerIconComponent, PlayerPermissionsComponent, PlayerPseudoResetComponent, PlayerHistoryComponent, PlayerContributionsComponent, PlayerNotificationsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-4', 'data-testid': 'player-detail' },
  template: `
    @if (player().isAdmin) {
      <p class="text-xs text-(--text-muted)" data-testid="player-admin-note">
        {{ 'admin.players.adminNote' | translate }}
      </p>
    }

    <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm" data-testid="player-facts">
      <dt style="color:var(--text-muted)">{{ 'admin.players.createdLabel' | translate }}</dt>
      <dd class="text-right tabular-nums text-(--text-hi)">{{ player().createdAt | date:'dd/MM/yyyy' }}</dd>
      <dt style="color:var(--text-muted)">{{ 'admin.players.colLastSeen' | translate }}</dt>
      <dd class="text-right tabular-nums text-(--text-hi)">
        @if (player().lastSeenAt; as lastSeenAt) {
          {{ 'admin.players.lastSeenAt' | translate: { date: (lastSeenAt | date:'dd/MM/yy'), time: (lastSeenAt | date:'HH:mm') } }}
        } @else {
          {{ 'admin.players.neverSeen' | translate }}
        }
      </dd>
      <dt style="color:var(--text-muted)">{{ 'admin.players.colGames' | translate }}</dt>
      <dd class="text-right tabular-nums text-(--text-hi)">{{ player().gamesPlayed }}</dd>
      <dt style="color:var(--text-muted)">{{ 'admin.players.colStreak' | translate }}</dt>
      <dd class="text-right tabular-nums inline-flex items-center justify-end gap-1" [title]="player().streakProtected ? ('admin.players.streakProtected' | translate) : ''"
        [style.color]="player().streakProtected ? 'var(--color-accent-2)' : (player().currentStreak > 0 ? 'var(--color-accent-3)' : 'var(--text-faint)')">
        <app-player-icon [name]="player().streakProtected ? 'snowflake' : 'flame'" />{{ player().currentStreak }}
      </dd>
      <dt style="color:var(--text-muted)">{{ 'admin.players.colFreezes' | translate }}</dt>
      <dd class="text-right tabular-nums inline-flex items-center justify-end gap-1" [style.color]="player().streakFreezes > 0 ? 'var(--color-accent-2)' : 'var(--text-faint)'">
        <app-player-icon name="snowflake" />{{ player().streakFreezes }}
      </dd>
    </dl>

    @if (player().notifications || notificationResults()) {
      <app-player-notifications data-testid="player-notifications" [devices]="player().notifications?.devices ?? []" [pending]="notificationPending()"
        [results]="notificationResults()" (tested)="notificationTested.emit()" (resetAsked)="notificationResetAsked.emit()" />
    }

    <app-player-permissions [definitions]="definitions()" [grantedKeys]="player().permissions" [pendingKeys]="pendingKeys()" [lockedKeys]="lockedKeys()"
      (toggled)="permissionToggled.emit($event)" />

    @if (contributes()) {
      <app-player-contributions [contributor]="contribution()" [status]="contributionStatus()" />
    }

    <app-player-pseudo-reset [pending]="pseudoPending()" [errorKey]="pseudoErrorKey()" (confirmed)="pseudoResetConfirmed.emit()" />

    <div data-testid="player-history">
      <app-player-history [games]="history()" [status]="historyStatus()" />
    </div>
  `,
})
export class PlayerDetailComponent {
  readonly player = input.required<RegisteredPlayer>();
  /** Les droits que l'écran connaît. */
  readonly definitions = input.required<readonly PermissionDefinition[]>();
  /** Les clés des droits de ce compte dont l'API n'a pas encore répondu. */
  readonly pendingKeys = input<readonly string[]>([]);
  /** Les clés qu'on ne peut pas retirer à ce compte (le dernier admin). */
  readonly lockedKeys = input<readonly string[]>([]);
  /** Les parties déjà lues, ou `null` si aucune lecture n'a encore abouti. */
  readonly history = input<readonly PlayerGame[] | null>(null);
  readonly historyStatus = input<'idle' | 'loading' | 'error'>('loading');
  /** Le compte a le droit de proposer : la section « Contributions » est montrée. */
  readonly contributes = input(false);
  /** Sa fiche de contributeur déjà lue, ou `null`. */
  readonly contribution = input<Contributor | null>(null);
  readonly contributionStatus = input<'idle' | 'loading' | 'error'>('loading');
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

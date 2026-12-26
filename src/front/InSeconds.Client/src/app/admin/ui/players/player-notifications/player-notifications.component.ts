import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { NotificationTestResult } from '../../../domain/registered-player';

/** Les notifications d'un compte dans sa fiche : ses appareils abonnés, l'envoi d'essai et son issue, la réinitialisation. */
@Component({
  selector: 'app-player-notifications',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2 text-sm' },
  template: `
    <p class="text-(--text-muted)">{{ 'admin.players.notificationsChip' | translate }}</p>
    @if (devices().length > 0) {
      <p class="text-(--text-hi)">{{ devices().join(', ') }}</p>
      <div class="flex flex-wrap gap-2">
        <button appButton variant="secondary" size="sm" type="button" [disabled]="pending()" (click)="tested.emit()" data-testid="notification-test">
          {{ 'admin.players.notificationTest' | translate }}
        </button>
        <button appButton variant="secondary" size="sm" type="button" [disabled]="pending()" (click)="resetAsked.emit()" data-testid="notification-reset">
          {{ 'admin.players.notificationReset' | translate }}
        </button>
      </div>
    }
    @for (result of results(); track $index) {
      <p class="text-(--text-body)" role="status" data-testid="notification-result">{{ result.device }} : {{ 'admin.players.notificationOutcome.' + result.outcome | translate }}</p>
    }
  `,
})
export class PlayerNotificationsComponent {
  readonly devices = input.required<readonly string[]>();
  readonly pending = input(false);
  readonly results = input<readonly NotificationTestResult[] | null>(null);

  readonly tested = output();
  readonly resetAsked = output();
}

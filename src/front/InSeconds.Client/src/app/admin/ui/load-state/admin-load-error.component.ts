import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ErrorMessageComponent } from '../../../ui/error-message/error-message.component';

/**
 * L'échec d'une lecture d'un écran de l'admin : le message (avec son code d'erreur) et « Réessayer », jamais une impasse. Le composant
 * n'appelle rien : il émet `retry`, la page relit.
 */
@Component({
  selector: 'app-admin-load-error',
  imports: [TranslatePipe, ButtonComponent, ErrorMessageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-3', 'data-testid': 'admin-load-error' },
  template: `
    <app-error-message class="self-stretch" [messageKey]="messageKey()" [traceId]="traceId()" />
    <button type="button" appButton variant="secondary" size="sm" data-testid="admin-retry" (click)="retry.emit()">{{ 'common.retry' | translate }}</button>
  `,
})
export class AdminLoadErrorComponent {
  /** La clé de traduction du message, donnée par `errorMessageKey()`. */
  readonly messageKey = input.required<string>();
  readonly traceId = input<string | null>(null);
  readonly retry = output();
}

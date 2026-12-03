import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';

/**
 * Une liste de l'admin sans ligne : ce qui manque (pas encore de donnée, ou aucun résultat pour les filtres) en une phrase, et, quand
 * il y a une sortie, le bouton qui la donne (« Effacer les filtres »). Le composant émet `action`, la page défait le filtre.
 */
@Component({
  selector: 'app-admin-empty-state',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-2 px-4 pb-4', '[attr.data-testid]': 'testId()' },
  template: `
    <p class="text-sm" role="status" style="color:var(--text-muted)">{{ messageKey() | translate }}</p>
    @if (actionKey(); as key) {
      <button type="button" appButton variant="neutral" size="sm" data-testid="admin-empty-action" (click)="action.emit()">{{ key | translate }}</button>
    }
  `,
})
export class AdminEmptyStateComponent {
  readonly messageKey = input.required<string>();
  /** Le `data-testid` de l'état, pour qu'un test retrouve un état précis parmi les autres. */
  readonly testId = input('admin-empty-state');
  /** Le libellé du bouton de sortie ; sans lui, pas de bouton. */
  readonly actionKey = input<string | null>(null);
  readonly action = output();
}

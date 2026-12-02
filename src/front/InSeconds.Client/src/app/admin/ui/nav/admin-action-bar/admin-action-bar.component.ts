import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ActionBarEntry } from '../../../domain/action-bar';

/**
 * La barre d'action contextuelle : elle prend la place du contrôle segmenté (téléphone) quand une page a des éléments choisis. À gauche la
 * sortie de la sélection (✕, 44 px) et le nombre choisi, à droite les actions groupées. Un seul bouton plein à la fois : c'est la page qui
 * donne `primary` à l'action principale.
 */
@Component({
  selector: 'app-admin-action-bar',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center gap-2 rounded-(--radius-card) p-1" style="background:var(--bg-surface);border:1px solid var(--border-medium)" role="toolbar"
      [attr.aria-label]="'admin.actionBar.label' | translate" data-testid="admin-action-bar">
      <button type="button" (click)="cleared.emit()" data-testid="admin-action-bar-clear" [attr.aria-label]="'admin.actionBar.clear' | translate"
        class="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-(--radius-button) text-lg touch-manipulation hover:text-(--text-hi)"
        style="color:var(--text-light);border:1px solid var(--border-neutral)">✕</button>
      <span class="min-w-0 flex-1 truncate text-sm" style="color:var(--text-hi)" role="status" data-testid="admin-action-bar-count"><span aria-hidden="true">{{ count() }}</span><span class="sr-only">{{ 'admin.actionBar.count' | translate: { count: count() } }}</span></span>
      @for (action of actions(); track action.id) {
        <button type="button" appButton size="sm" [variant]="action.variant" class="shrink-0 min-h-11!" [disabled]="action.disabled"
          (click)="actionRun.emit(action.id)" [attr.data-testid]="'admin-action-' + action.id">{{ action.labelKey | translate: action.labelParams }}</button>
      }
    </div>
  `,
})
export class AdminActionBarComponent {
  readonly count = input.required<number>();
  readonly actions = input.required<readonly ActionBarEntry[]>();
  readonly cleared = output();
  readonly actionRun = output<string>();
}

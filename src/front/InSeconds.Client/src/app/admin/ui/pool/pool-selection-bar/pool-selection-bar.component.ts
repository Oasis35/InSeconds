import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';

/**
 * La barre contextuelle des actions groupées du pool : elle n'existe que tant que des morceaux sont cochés. Collée en bas de l'écran
 * (au-dessus de la barre des domaines sur téléphone, en bas de la fenêtre sur PC), elle reste sous le doigt quand la liste est longue :
 * le nombre de morceaux cochés, « Tout déselectionner », « Revérifier » (l'extrait chez Deezer) et « Supprimer » (grisé, avec sa raison
 * écrite, si la sélection contient un morceau déjà joué). Le contenant est neutre : aucune couleur n'y est posée, le rouge est celui du bouton.
 */
@Component({
  selector: 'app-pool-selection-bar',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'sticky z-10 block bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-3' },
  template: `
    <div class="rounded-(--radius-card) px-3 py-2 flex flex-col gap-1.5" role="region" [attr.aria-label]="'admin.pool.selectionBar.label' | translate"
      style="background:var(--bg-surface-2);border:1px solid var(--border-strong)" data-testid="selection-bar">
      <div class="flex flex-wrap items-center gap-2">
        <span class="text-sm flex-1 min-w-24" style="color:var(--text-hi)" data-testid="selection-count">{{ 'admin.pool.selected' | translate: { count: count() } }}</span>
        <button type="button" appButton variant="ghost" size="sm" class="touch-target" (click)="deselectAll.emit()" data-testid="deselect-all">
          {{ 'admin.pool.deselectAll' | translate }}
        </button>
        <button type="button" appButton variant="neutral" size="sm" class="touch-target" (click)="recheck.emit()" [disabled]="rechecking()"
          [title]="'admin.pool.recheckSelectionTitle' | translate" data-testid="recheck-selection">
          {{ (rechecking() ? 'admin.pool.rechecking' : 'admin.pool.recheck') | translate: { count: count() } }}
        </button>
        <button type="button" appButton variant="danger" size="sm" class="touch-target" (click)="delete.emit()" [disabled]="hasUsedTrack()"
          [attr.aria-describedby]="hasUsedTrack() ? 'selection-delete-hint' : null" data-testid="delete-selection">
          {{ 'admin.pool.delete' | translate: { count: count() } }}
        </button>
      </div>
      @if (hasUsedTrack()) {
        <p id="selection-delete-hint" class="text-xs" style="color:var(--text-muted)" data-testid="delete-hint">{{ 'admin.pool.deleteUsedSelection' | translate }}</p>
      }
    </div>
  `,
  styles: `
    @media (pointer: coarse) {
      button.touch-target { min-height: 2.75rem; }
    }
  `,
})
export class PoolSelectionBarComponent {
  readonly count = input.required<number>();
  /** La sélection contient un morceau déjà joué : il ne se supprime pas (409), le bouton est grisé et dit pourquoi. */
  readonly hasUsedTrack = input(false);
  /** Un contrôle d'extraits est en cours pour la sélection. */
  readonly rechecking = input(false);

  readonly deselectAll = output();
  readonly recheck = output();
  readonly delete = output();
}

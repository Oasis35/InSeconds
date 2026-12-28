import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

let nextTitleId = 0;

/**
 * Où la feuille se montre : `modal` (téléphone : plein écran, elle se comporte en fenêtre et le focus y reste) ou `panel` (PC : fixée au bord droit de l'écran, avec son
 * propre défilement).
 */
export type AdminDetailMode = 'panel' | 'modal';

/**
 * La feuille de détail du kit admin : on choisit une ligne d'une liste, ses actions s'ouvrent ici, plein écran sur téléphone, à droite de la liste (qui reste visible et
 * utilisable) sur PC : son `mode`. Le focus entre dans la feuille à l'ouverture et retourne à l'élément d'origine à la fermeture ; Échap et la croix la
 * ferment. La page tient l'état dans l'adresse (`injectDetailParam`) : Retour du navigateur ferme la feuille.
 */
@Component({
  selector: 'app-admin-detail',
  imports: [CdkTrapFocus, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // La feuille commence sous le bandeau d'environnement (hauteur nulle en prod) et ne prend aucune place dans la page (ni colonne vide, ni écart).
  host: { class: 'contents' },
  template: `
    <section [cdkTrapFocus]="modal()" cdkTrapFocusAutoCapture
      class="fixed z-20 flex flex-col overflow-hidden inset-x-0 bottom-0 top-(--env-banner-h) lg:left-auto lg:w-[26rem] lg:border-l"
      style="border-color:var(--border-medium);background:var(--bg-surface-2)"
      [attr.role]="modal() ? 'dialog' : 'complementary'" [attr.aria-modal]="modal() ? 'true' : null" [attr.aria-labelledby]="titleId"
      data-testid="admin-detail" (keydown.escape)="closed.emit()">
      <header class="flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] shrink-0" style="border-bottom:1px solid var(--border-medium)">
        <h2 [id]="titleId" class="min-w-0 truncate text-base font-semibold text-(--text-hi)" data-testid="admin-detail-title">{{ heading() }}</h2>
        <button type="button" (click)="closed.emit()" data-testid="admin-detail-close" [attr.aria-label]="'admin.detail.close' | translate"
          class="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-(--radius-button) text-lg transition-colors hover:text-(--text-hi)"
          style="color:var(--text-light);border:1px solid var(--border-neutral)">✕</button>
      </header>
      <div class="flex-1 overflow-y-auto touch-manipulation p-4 flex flex-col gap-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <ng-content />
      </div>
    </section>
  `,
})
export class AdminDetailComponent {
  /** Le titre de la feuille (le nom de l'élément). */
  readonly heading = input.required<string>();
  readonly mode = input<AdminDetailMode>('panel');

  readonly closed = output();

  protected readonly modal = computed(() => this.mode() === 'modal');
  protected readonly titleId = `admin-detail-title-${nextTitleId++}`;
}

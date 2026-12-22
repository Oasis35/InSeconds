import { CdkTrapFocus } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, input, output, untracked, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

let nextTitleId = 0;

/**
 * La feuille de détail du kit admin : on choisit une ligne d'une liste, ses actions s'ouvrent ici. Plein écran sur téléphone (`modal`
 * : elle se comporte en fenêtre, le focus y reste), panneau à droite sur PC (la liste reste visible et utilisable à côté) : fixé au
 * bord de l'écran avec son propre défilement, ou, avec `inline`, une carte dans la page que la page place en colonne et qui défile
 * avec elle. Le focus entre dans la feuille à l'ouverture et retourne à l'élément d'origine à la fermeture ; Échap et la croix la
 * ferment. La page tient l'état dans l'adresse (`injectDetailParam`) : Retour du navigateur ferme la feuille.
 */
@Component({
  selector: 'app-admin-detail',
  imports: [CdkTrapFocus, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section #sheet [cdkTrapFocus]="modal()" cdkTrapFocusAutoCapture
      [class]="inline() ? 'flex flex-col rounded-xl' : 'fixed z-20 flex flex-col overflow-hidden inset-0 lg:inset-y-0 lg:left-auto lg:w-[26rem] lg:border-l'"
      [style.background]="inline() ? 'var(--bg-surface)' : 'var(--bg-surface-2)'" style="border-color:var(--border-medium)"
      [attr.role]="modal() ? 'dialog' : 'complementary'" [attr.aria-modal]="modal() ? 'true' : null" [attr.aria-labelledby]="titleId"
      data-testid="admin-detail" (keydown.escape)="closed.emit()">
      <header [class]="inline() ? 'flex items-center justify-between gap-3 px-4 pt-4 shrink-0' : 'flex items-center justify-between gap-3 px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] shrink-0'"
        [style.border-bottom]="inline() ? null : '1px solid var(--border-medium)'">
        <h2 [id]="titleId" class="min-w-0 truncate text-base font-semibold" style="color:var(--text-hi)" data-testid="admin-detail-title">{{ heading() }}</h2>
        <button type="button" (click)="closed.emit()" data-testid="admin-detail-close" [attr.aria-label]="'admin.detail.close' | translate"
          class="shrink-0 w-11 h-11 inline-flex items-center justify-center rounded-(--radius-button) text-lg transition-colors hover:text-(--text-hi)"
          style="color:var(--text-light);border:1px solid var(--border-neutral)">✕</button>
      </header>
      <div [class]="inline() ? 'p-4 flex flex-col gap-4' : 'flex-1 overflow-y-auto touch-manipulation p-4 flex flex-col gap-4 pb-[max(1rem,env(safe-area-inset-bottom))]'">
        <ng-content />
      </div>
    </section>
  `,
})
export class AdminDetailComponent {
  /** Le titre de la feuille (le nom de l'élément). */
  readonly heading = input.required<string>();
  /** Téléphone : la feuille est plein écran et retient le focus, comme une fenêtre. */
  readonly modal = input(false);
  /** La feuille est une carte dans la page (la page la place), sans position fixe ni défilement propre. */
  readonly inline = input(false);
  /** L'élément montré : quand il change sans que la feuille se ferme, une carte sortie par le haut de l'écran y revient. */
  readonly contentKey = input<unknown>(null);

  readonly closed = output();

  protected readonly titleId = `admin-detail-title-${nextTitleId++}`;
  private readonly sheet = viewChild.required<ElementRef<HTMLElement>>('sheet');

  constructor() {
    afterRenderEffect(() => {
      this.contentKey();
      if (!untracked(this.inline)) return;
      const element = untracked(this.sheet).nativeElement;
      if (element.getBoundingClientRect().top < 0) element.scrollIntoView({ block: 'start' });
    });
  }
}

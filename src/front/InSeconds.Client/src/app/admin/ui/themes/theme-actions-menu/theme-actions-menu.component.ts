import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';

/**
 * Le menu « ⋯ » du détail d'un thème : les deux actions destructives, « Vider le thème » (grisé sur un thème vide) et « Supprimer » (grisé
 * tant qu'il a des morceaux, avec sa raison écrite). Le menu ne rougit rien : la page demande la confirmation (en rouge) avant de vider.
 */
@Component({
  selector: 'app-theme-actions-menu',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative',
    '(document:click)': 'closeOnOutside($event)',
    '(keydown.escape)': 'open.set(false)',
  },
  template: `
    <button type="button" appButton variant="neutral" size="sm" (click)="open.set(!open())" [attr.aria-expanded]="open()"
      [attr.aria-label]="'admin.themes.moreActions' | translate" data-testid="theme-more"
      class="touch-target w-11 !px-0 shrink-0 text-lg leading-none">
      <span aria-hidden="true">⋯</span>
    </button>
    @if (open()) {
      <div class="absolute right-0 top-12 z-20 w-[min(16rem,calc(100vw-2rem))] rounded-(--radius-button) p-1 flex flex-col"
        style="background:var(--bg-surface-2);border:1px solid var(--border-medium)" data-testid="theme-more-menu">
        <button type="button" [disabled]="total() === 0" (click)="pick(true)" data-testid="theme-clear"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-(--bg-inactive) disabled:opacity-50" style="color:var(--text-hi)">
          {{ 'admin.themes.clear' | translate }}
        </button>
        <button type="button" [disabled]="total() > 0" (click)="pick(false)" data-testid="theme-delete"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-(--bg-inactive) flex flex-col">
          <span style="color:var(--text-hi)" [class.opacity-50]="total() > 0">{{ 'admin.themes.delete' | translate }}</span>
          @if (total() > 0) {
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.themes.deleteBlocked' | translate }}</span>
          }
        </button>
      </div>
    }
  `,
  styles: `
    @media (pointer: coarse), (max-width: 1023.98px) {
      button.touch-target { min-height: 2.75rem; }
    }
  `,
})
export class ThemeActionsMenuComponent {
  /** Le nombre de morceaux du thème. */
  readonly total = input.required<number>();
  readonly clear = output();
  readonly remove = output();

  protected readonly open = signal(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected pick(clear: boolean): void {
    this.open.set(false);
    if (clear) this.clear.emit();
    else this.remove.emit();
  }

  protected closeOnOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }
}

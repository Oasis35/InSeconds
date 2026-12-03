import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Le menu « ⋯ » du détail d'un thème : les deux actions destructives, « Vider le thème » (grisé sur un thème vide) et « Supprimer » (grisé
 * tant qu'il a des morceaux, avec sa raison écrite). Le menu ne rougit rien : la page demande la confirmation (en rouge) avant de vider.
 */
@Component({
  selector: 'app-theme-actions-menu',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative',
    '(document:click)': 'closeOnOutside($event)',
    '(keydown.escape)': 'open.set(false)',
  },
  template: `
    <button type="button" (click)="open.set(!open())" [attr.aria-expanded]="open()" aria-haspopup="menu"
      [attr.aria-label]="'admin.themes.moreActions' | translate" data-testid="theme-more"
      class="w-11 h-11 shrink-0 flex items-center justify-center rounded-(--radius-button) text-lg leading-none" style="background:var(--bg-inactive);color:var(--text-hi)">
      <span aria-hidden="true">⋯</span>
    </button>
    @if (open()) {
      <div role="menu" class="absolute right-0 top-12 z-20 w-[min(16rem,calc(100vw-2rem))] rounded-(--radius-button) p-1 flex flex-col shadow-lg"
        style="background:var(--bg-surface-2);border:1px solid var(--border-medium)" data-testid="theme-more-menu">
        <button type="button" role="menuitem" [disabled]="total() === 0" (click)="pick(true)" data-testid="theme-clear"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50" style="color:var(--text-hi)">
          {{ 'admin.themes.clear' | translate }}
        </button>
        <button type="button" role="menuitem" [disabled]="total() > 0" (click)="pick(false)" data-testid="theme-delete"
          class="min-h-11 px-3 py-2 text-left text-sm rounded-md hover:bg-white/[0.06] disabled:opacity-50 flex flex-col">
          <span style="color:var(--text-hi)">{{ 'admin.themes.delete' | translate }}</span>
          @if (total() > 0) {
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.themes.deleteBlocked' | translate }}</span>
          }
        </button>
      </div>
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

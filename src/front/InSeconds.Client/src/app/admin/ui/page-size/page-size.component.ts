import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

let nextId = 0;

/**
 * Le choix du nombre de lignes affichées d'une liste : un groupe de boutons à cocher (`aria-pressed`), un seul actif, cibles de 44 px au toucher.
 * Ne garde rien : la page qui l'emploie fournit la valeur et mémorise le choix.
 */
@Component({
  selector: 'app-page-size',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'inline-flex items-center gap-2' },
  template: `
    <span class="text-xs" style="color:var(--text-muted)" [id]="labelId">{{ 'admin.pageSize.label' | translate }}</span>
    <span role="group" [attr.aria-labelledby]="labelId" class="inline-flex gap-1">
      @for (size of sizes(); track size) {
        <button type="button" [attr.aria-pressed]="size === value()" (click)="choose(size)" [attr.data-testid]="'page-size-' + size"
          class="min-h-11 min-w-11 px-2 text-sm rounded-(--radius-button) lg:min-h-9 lg:min-w-9"
          [style.background]="size === value() ? 'var(--bg-inactive)' : 'transparent'"
          [style.color]="size === value() ? 'var(--text-hi)' : 'var(--text-muted)'"
          [style.border]="'1px solid ' + (size === value() ? 'var(--border-medium)' : 'var(--border-neutral)')">{{ size }}</button>
      }
    </span>
  `,
})
export class PageSizeComponent {
  protected readonly labelId = `page-size-label-${nextId++}`;
  readonly sizes = input.required<readonly number[]>();
  readonly value = input.required<number>();
  readonly valueChange = output<number>();

  protected choose(size: number): void {
    if (size !== this.value()) this.valueChange.emit(size);
  }
}

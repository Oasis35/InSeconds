import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PreviewFilter, StatusFilter } from '../../../domain/pool-filters';

/**
 * Barre d'outils du pool : les compteurs (morceaux, désactivés, sans extrait), qui sont des filtres cliquables (le compteur actif est
 * marqué, « tous » les défait), et le bouton qui ouvre ou ferme le panneau d'ajout, précédé du contenu projeté par la page (le menu
 * « Actions (N) », `PoolActionsMenuComponent`).
 */
@Component({
  selector: 'app-pool-toolbar',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="'admin.pool.countFilters' | translate" data-testid="pool-counts">
          <button type="button" data-testid="count-filter-all" [attr.aria-pressed]="noCountFilter()" (click)="showAll.emit()"
            class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
            [style.background]="noCountFilter() ? 'var(--bg-inactive)' : null" [style.color]="noCountFilter() ? 'var(--text-hi)' : 'var(--text-light)'"
            [style.border]="noCountFilter() ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'">
            {{ 'admin.pool.totalCount' | translate: { count: totalCount() } }}
          </button>
          @if (disabledCount() > 0 || statusFilter() === 'disabled') {
          <button type="button" data-testid="count-filter-disabled" [attr.aria-pressed]="statusFilter() === 'disabled'" (click)="statusChange.emit(statusFilter() === 'disabled' ? 'all' : 'disabled')"
            class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
            [style.background]="statusFilter() === 'disabled' ? 'var(--bg-inactive)' : null" [style.color]="statusFilter() === 'disabled' ? 'var(--text-hi)' : 'var(--text-light)'"
            [style.border]="statusFilter() === 'disabled' ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'">
            {{ 'admin.pool.disabledCount' | translate: { count: disabledCount() } }}
          </button>
          }
          @if (missingPreviewCount() > 0 || previewFilter() === 'missing') {
          <button type="button" data-testid="count-filter-missing" [attr.aria-pressed]="previewFilter() === 'missing'" (click)="previewChange.emit(previewFilter() === 'missing' ? 'all' : 'missing')"
            class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
            [style.background]="previewFilter() === 'missing' ? 'var(--bg-inactive)' : null" [style.color]="previewFilter() === 'missing' ? 'var(--text-hi)' : 'var(--text-light)'"
            [style.border]="previewFilter() === 'missing' ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'">
            {{ 'admin.pool.missingPreviewCount' | translate: { count: missingPreviewCount() } }}
          </button>
          }
        </div>
        <button type="button" (click)="sortHardest.emit()" [attr.aria-pressed]="hardestFirst()" data-testid="sort-hardest"
          class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
          style="color:var(--text-light);border:1px solid var(--border-neutral)">
          {{ 'admin.pool.hardestFirst' | translate }}@if (hardestFirst()) { <span class="text-[10px]" aria-hidden="true">▲</span> }
        </button>
        </div>
      <div class="flex items-center gap-2 shrink-0">
        <ng-content />
        <button type="button" (click)="toggleAdd.emit()"
          class="text-sm font-medium px-3 py-1.5 min-h-11 lg:min-h-0 rounded-lg transition-colors flex items-center gap-1 shrink-0"
          style="background:var(--bg-inactive);color:var(--text-light);border:1px solid var(--border-strong)">
          {{ (addPanelOpen() ? 'admin.pool.close' : 'admin.pool.add') | translate }}
        </button>
      </div>
    </div>
  `,
})
export class PoolToolbarComponent {
  readonly totalCount = input.required<number>();
  readonly disabledCount = input.required<number>();
  readonly missingPreviewCount = input.required<number>();
  readonly addPanelOpen = input.required<boolean>();
  /** Le tri « Les moins trouvés » est celui en cours. */
  readonly hardestFirst = input(false);
  /** Les filtres que les compteurs posent : un compteur actif est un filtre en cours, « tous » les défait. */
  readonly statusFilter = input<StatusFilter>('all');
  readonly previewFilter = input<PreviewFilter>('all');

  readonly toggleAdd = output();
  readonly sortHardest = output();
  readonly statusChange = output<StatusFilter>();
  readonly previewChange = output<PreviewFilter>();
  /** Défait les filtres des compteurs : le compteur « tous ». */
  readonly showAll = output();

  protected readonly noCountFilter = computed(() => this.statusFilter() === 'all' && this.previewFilter() === 'all');
}

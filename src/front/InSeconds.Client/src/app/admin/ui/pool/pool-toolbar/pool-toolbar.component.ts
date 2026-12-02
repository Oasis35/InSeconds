import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CooldownTone } from '../../../domain/cooldown';
import { PreviewFilter, StatusFilter } from '../../../domain/pool-filters';
import { POOL_VIEW } from '../../../domain/pool-views';

const COOLDOWN_COLOR: Record<CooldownTone, string> = {
  low: 'var(--color-fail)',
  medium: 'var(--color-warn)',
  high: 'var(--color-success)',
};

/**
 * Barre d'outils du pool. Dans la vue générale : les compteurs (morceaux, désactivés, sans extrait), qui sont des filtres cliquables (le compteur actif est marqué, « tous » les défait) ou, quand des
 * morceaux sont sélectionnés, leur nombre et la suppression groupée ; et le bouton qui ouvre ou ferme le panneau d'ajout.
 * Dans la vue d'un mode (lecture seule) : disponibles et utilisés par ce mode, désactivés et, pour le Daily, le
 * cooldown appliqué aujourd'hui, coloré selon le seuil d'alerte.
 */
@Component({
  selector: 'app-pool-toolbar',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-wrap items-center justify-between gap-3">
      @if (isPool() && selectedCount() > 0) {
        <div class="flex flex-wrap items-center gap-3">
          <span class="text-xs" style="color:var(--text-light)">{{ 'admin.pool.selected' | translate: { count: selectedCount() } }}</span>
          <button type="button" (click)="deselectAll.emit()" class="text-xs transition-colors" style="color:var(--text-muted)">
            {{ 'admin.pool.deselectAll' | translate }}
          </button>
          <button type="button" (click)="recheckSelection.emit()" [disabled]="rechecking()" data-testid="recheck-selection"
            class="text-xs font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            style="background:var(--bg-inactive);color:var(--text-light);border:1px solid var(--border-strong)"
            [title]="'admin.pool.recheckSelectionTitle' | translate">
            {{ (rechecking() ? 'admin.pool.rechecking' : 'admin.pool.recheck') | translate: { count: selectedCount() } }}
          </button>
          <span [title]="selectionHasUsedTrack() ? ('admin.pool.deleteUsedSelection' | translate) : ''">
            <button type="button" (click)="deleteSelection.emit()" [disabled]="selectionHasUsedTrack()"
              class="text-xs font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              style="background:var(--bg-danger);color:var(--text-on-primary)">
              {{ 'admin.pool.delete' | translate: { count: selectedCount() } }}
            </button>
          </span>
        </div>
      } @else {
        <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div class="flex flex-wrap items-center gap-2" role="group" [attr.aria-label]="'admin.pool.countFilters' | translate" data-testid="pool-counts">
          @if (isPool()) {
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
          } @else {
            <button type="button" data-testid="count-filter-available" [attr.aria-pressed]="statusFilter() === 'available'" (click)="statusChange.emit(statusFilter() === 'available' ? 'all' : 'available')"
              class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
              [style.background]="statusFilter() === 'available' ? 'var(--bg-inactive)' : null" [style.color]="statusFilter() === 'available' ? 'var(--text-hi)' : 'var(--text-light)'"
              [style.border]="statusFilter() === 'available' ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'">
              {{ 'admin.pool.availableCount' | translate: { count: availableCount() } }}
            </button>
            <button type="button" data-testid="count-filter-used" [attr.aria-pressed]="statusFilter() === 'used'" (click)="statusChange.emit(statusFilter() === 'used' ? 'all' : 'used')"
              class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
              [style.background]="statusFilter() === 'used' ? 'var(--bg-inactive)' : null" [style.color]="statusFilter() === 'used' ? 'var(--text-hi)' : 'var(--text-light)'"
              [style.border]="statusFilter() === 'used' ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'">
              {{ 'admin.pool.usedCount' | translate: { count: usedCount() } }}
            </button>
            @if (disabledCount() > 0 || statusFilter() === 'disabled') {
            <button type="button" data-testid="count-filter-disabled" [attr.aria-pressed]="statusFilter() === 'disabled'" (click)="statusChange.emit(statusFilter() === 'disabled' ? 'all' : 'disabled')"
              class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
              [style.background]="statusFilter() === 'disabled' ? 'var(--bg-inactive)' : null" [style.color]="statusFilter() === 'disabled' ? 'var(--text-hi)' : 'var(--text-light)'"
              [style.border]="statusFilter() === 'disabled' ? '1px solid var(--border-strong)' : '1px solid var(--border-neutral)'">
              {{ 'admin.pool.disabledCount' | translate: { count: disabledCount() } }}
            </button>
            }
            @if (cooldownDays() !== null) {
              <span class="text-xs" style="color:var(--text-muted)" data-testid="pool-cooldown" [style.color]="cooldownColor()" [title]="'admin.pool.cooldownHint' | translate">{{ 'admin.pool.cooldown' | translate: { days: cooldownDays() } }}</span>
            }
          }
        </div>
        <button type="button" (click)="sortHardest.emit()" [attr.aria-pressed]="hardestFirst()" data-testid="sort-hardest"
          class="text-xs px-2.5 py-1 min-h-11 lg:min-h-8 rounded-(--radius-button) transition-colors hover:text-(--text-hi)"
          style="color:var(--text-light);border:1px solid var(--border-neutral)">
          {{ 'admin.pool.hardestFirst' | translate }}@if (hardestFirst()) { <span class="text-[10px]" aria-hidden="true">▲</span> }
        </button>
        </div>
      }
      @if (isPool()) {
        <button type="button" (click)="toggleAdd.emit()"
          class="text-sm font-medium px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1 shrink-0"
          style="background:var(--bg-inactive);color:var(--text-light);border:1px solid var(--border-strong)">
          {{ (addPanelOpen() ? 'admin.pool.close' : 'admin.pool.add') | translate }}
        </button>
      }
    </div>
  `,
})
export class PoolToolbarComponent {
  /** La vue affichée : `pool`, ou l'identifiant d'un mode. */
  readonly view = input.required<string>();
  readonly selectedCount = input.required<number>();
  readonly selectionHasUsedTrack = input.required<boolean>();
  readonly totalCount = input.required<number>();
  readonly availableCount = input.required<number>();
  readonly usedCount = input.required<number>();
  readonly disabledCount = input.required<number>();
  readonly missingPreviewCount = input.required<number>();
  /** Le cooldown appliqué aujourd'hui, en jours ; `null` s'il n'est pas lu (rien n'est affiché). */
  readonly cooldownDays = input.required<number | null>();
  readonly cooldownTone = input.required<CooldownTone | null>();
  readonly addPanelOpen = input.required<boolean>();
  /** Un contrôle d'extraits est en cours pour la sélection. */
  readonly rechecking = input(false);
  /** Le tri « Les moins trouvés » est celui en cours. */
  readonly hardestFirst = input(false);
  /** Les filtres que les compteurs posent : un compteur actif est un filtre en cours, « tous » les défait. */
  readonly statusFilter = input<StatusFilter>('all');
  readonly previewFilter = input<PreviewFilter>('all');

  readonly deselectAll = output();
  readonly deleteSelection = output();
  readonly recheckSelection = output();
  readonly toggleAdd = output();
  readonly sortHardest = output();
  readonly statusChange = output<StatusFilter>();
  readonly previewChange = output<PreviewFilter>();
  /** Défait les filtres des compteurs : le compteur « tous ». */
  readonly showAll = output();

  protected readonly isPool = computed(() => this.view() === POOL_VIEW);
  protected readonly noCountFilter = computed(() => this.statusFilter() === 'all' && this.previewFilter() === 'all');
  protected readonly cooldownColor = computed(() => {
    const tone = this.cooldownTone();
    return tone === null ? null : COOLDOWN_COLOR[tone];
  });
}

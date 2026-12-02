import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { CohortRow, day1Rate, day7Rate, isSmallCohort } from '../../../domain/stats';

/**
 * « Reviennent-ils ? » : une ligne par groupe (source ou appareil), précédée de la ligne « Tous » (`overall`) quand elle est donnée, avec les
 * arrivés et la part revenue le lendemain (J+1) et une semaine après (J+7). Sous chaque taux, `revenus / éligibles` : le dénominateur est
 * écrit. Un taux n'existe que si quelqu'un a eu le temps de revenir (« · » sinon), et reste **grisé sous 10 éligibles** : trop peu de joueurs
 * pour le lire. `labelPrefix` donne la clé i18n d'une clé connue (`admin.sources`, `admin.stats.devices`) ; une clé inconnue (un domaine)
 * s'affiche telle quelle. Sans ligne, un message à la place du tableau vide.
 */
@Component({
  selector: 'app-stats-cohort-table',
  imports: [NgTemplateOutlet, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col text-sm" data-testid="cohort-table">
      <div class="grid grid-cols-[1fr_3.5rem_4rem_4rem] gap-2 pb-1 text-xs" style="color:var(--text-muted)">
        <span></span>
        <span class="text-right">{{ 'admin.stats.colArrived' | translate }}</span>
        <span class="text-right">{{ 'admin.stats.colDay1' | translate }}</span>
        <span class="text-right">{{ 'admin.stats.colDay7' | translate }}</span>
      </div>
      @if (overall(); as all) {
        <ng-container *ngTemplateOutlet="line; context: { $implicit: all, total: true }" />
      }
      @for (row of rows(); track row.key) {
        <ng-container *ngTemplateOutlet="line; context: { $implicit: row, total: false }" />
      } @empty {
        @if (!overall()) {
          <p class="py-2 text-xs border-t" style="color:var(--text-muted);border-color:var(--text-sep)" data-testid="cohort-empty">{{ 'admin.stats.noCohort' | translate }}</p>
        }
      }
    </div>

    <ng-template #line let-row let-total="total">
      <div class="grid grid-cols-[1fr_3.5rem_4rem_4rem] gap-2 py-1.5 border-t items-baseline" style="border-color:var(--text-sep)" data-testid="cohort-row">
        <span class="truncate" [class.font-semibold]="total" style="color:var(--text-hi)">{{ total ? ('admin.stats.all' | translate) : isKnown(row.key) ? ((labelPrefix() + '.' + row.key) | translate) : row.key }}</span>
        <span class="text-right tabular-nums">{{ row.newPlayers }}</span>
        <span class="text-right tabular-nums flex flex-col leading-tight" data-testid="cohort-day1" [attr.data-small]="small(row.day1Eligible)">
          <span [style.color]="color(day1(row), row.day1Eligible)">{{ format(day1(row)) }}</span>
          <span class="text-xs" style="color:var(--text-faint)">{{ row.day1Returned }} / {{ row.day1Eligible }}</span>
        </span>
        <span class="text-right tabular-nums flex flex-col leading-tight" data-testid="cohort-day7" [attr.data-small]="small(row.day7Eligible)">
          <span [style.color]="color(day7(row), row.day7Eligible)">{{ format(day7(row)) }}</span>
          <span class="text-xs" style="color:var(--text-faint)">{{ row.day7Returned }} / {{ row.day7Eligible }}</span>
        </span>
      </div>
    </ng-template>
  `,
})
export class StatsCohortTableComponent {
  readonly rows = input.required<readonly CohortRow[]>();
  readonly labelPrefix = input.required<string>();
  /** Les clés qui ont un libellé traduit. */
  readonly knownKeys = input<readonly string[]>([]);
  /** La ligne « Tous » (tous les arrivés), montrée en premier ; `null` : pas de ligne de tête. */
  readonly overall = input<CohortRow | null>(null);

  protected day1(row: CohortRow): number | null { return day1Rate(row); }
  protected day7(row: CohortRow): number | null { return day7Rate(row); }
  protected format(rate: number | null): string { return rate === null ? '·' : `${rate} %`; }
  protected small(eligible: number): boolean { return isSmallCohort(eligible); }

  protected isKnown(key: string): boolean {
    return this.knownKeys().includes(key);
  }

  /** Vert à partir de 40 %, jaune de 20 % à 39 %, rouge dessous ; gris sans donnée et sous 10 éligibles. */
  protected color(rate: number | null, eligible: number): string {
    if (rate === null || isSmallCohort(eligible)) return 'var(--text-muted)';
    if (rate >= 40) return 'var(--color-success)';
    return rate >= 20 ? 'var(--color-warn)' : 'var(--color-fail)';
  }
}

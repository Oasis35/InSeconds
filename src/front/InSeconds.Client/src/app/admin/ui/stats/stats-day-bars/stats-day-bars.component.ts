import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BarChartComponent, BarChartSeries } from '../../../../ui/charts/bar-chart/bar-chart.component';

/** Un jour de barres : ses parts empilées, de bas en haut, dans l'ordre des couleurs de la légende. */
export interface DayBar {
  day: string;
  parts: readonly number[];
}

/** Une couleur de la légende : son libellé (clé i18n) et un token de couleur. */
export interface BarLegend {
  labelKey: string;
  color: string;
}

/**
 * Les barres par jour, empilées (habitués et nouveaux ; terminées, abandonnées et expirées) : le graphique de la façade `ui/charts`,
 * étiquettes en `jj/mm`. Les couleurs et la légende viennent de la page.
 */
@Component({
  selector: 'app-stats-day-bars',
  imports: [BarChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-bar-chart data-testid="day-bars" [labels]="labels()" [series]="series()" [stacked]="true" [ariaLabel]="ariaLabel()" />`,
})
export class StatsDayBarsComponent {
  readonly bars = input.required<readonly DayBar[]>();
  readonly legend = input.required<readonly BarLegend[]>();
  readonly ariaLabel = input.required<string>();

  protected readonly labels = computed(() => this.bars().map(b => `${b.day.slice(8, 10)}/${b.day.slice(5, 7)}`));
  protected readonly series = computed<BarChartSeries[]>(() =>
    this.legend().map((item, index) => ({ labelKey: item.labelKey, color: item.color, values: this.bars().map(b => b.parts[index] ?? 0) })));
}

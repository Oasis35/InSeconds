import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BarChartComponent, BarChartSeries } from '../../../../ui/charts/bar-chart/bar-chart.component';

/** Un jour de barres : ses parts empilées, de bas en haut, dans l'ordre des couleurs de la légende. */
export interface DayBar {
  day: string;
  /** Une valeur par couleur de la légende ; `null` : pas de donnée ce jour-là (aucune barre). */
  parts: readonly (number | null)[];
}

/** Une couleur de la légende : son libellé (clé i18n) et un token de couleur. */
export interface BarLegend {
  labelKey: string;
  color: string;
}

/**
 * Les barres par jour (empilées ou côte à côte) : le graphique de la façade `ui/charts`, étiquettes en `jj/mm`. Un jour sans donnée est une
 * barre vide, jamais un trou. Un toucher sur la colonne d'un jour en donne les valeurs (et le total, quand `totalKey` est donné). Les couleurs
 * et la légende viennent de la page.
 */
@Component({
  selector: 'app-stats-day-bars',
  imports: [BarChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-bar-chart data-testid="day-bars" [labels]="labels()" [series]="series()" [stacked]="stacked()" [ariaLabel]="ariaLabel()" [totalKey]="totalKey()" />`,
})
export class StatsDayBarsComponent {
  readonly bars = input.required<readonly DayBar[]>();
  readonly legend = input.required<readonly BarLegend[]>();
  readonly ariaLabel = input.required<string>();
  /** Les parts s'empilent (une barre par jour) ; sinon elles se mettent côte à côte. */
  readonly stacked = input(true);
  /** Clé i18n de la ligne « total » de l'infobulle d'une barre empilée. */
  readonly totalKey = input<string | null>(null);

  protected readonly labels = computed(() => this.bars().map(b => `${b.day.slice(8, 10)}/${b.day.slice(5, 7)}`));
  protected readonly series = computed<BarChartSeries[]>(() =>
    this.legend().map((item, index) => ({ labelKey: item.labelKey, color: item.color, values: this.bars().map(b => b.parts[index] ?? null) })));
}

import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { BarChartComponent, BarChartSeries } from '../../../../ui/charts/bar-chart/bar-chart.component';
import { AudienceWeek } from '../../../domain/stats';

/**
 * Les joueurs par semaine, chacun compté une fois : habitués en violet foncé, nouveaux en violet clair (les autres joueurs, deux teintes),
 * le reste en gris. L'étiquette est le premier jour de la semaine ; un toucher sur une barre donne ses valeurs et leur total.
 */
@Component({
  selector: 'app-audience-weeks',
  imports: [BarChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<app-bar-chart [labels]="labels()" [series]="series()" [stacked]="true" ariaLabel="admin.audience.weeksTitle" totalKey="admin.audience.total" />`,
})
export class AudienceWeeksComponent {
  readonly weeks = input.required<readonly AudienceWeek[]>();

  protected readonly labels = computed(() => this.weeks().map(w => `${w.start.slice(8, 10)}/${w.start.slice(5, 7)}`));
  protected readonly series = computed<BarChartSeries[]>(() => [
    { labelKey: 'admin.audience.weekRegulars', color: 'var(--avatar-3)', values: this.weeks().map(w => w.regulars) },
    { labelKey: 'admin.audience.weekOthers', color: 'var(--text-muted)', values: this.weeks().map(w => w.others) },
    { labelKey: 'admin.audience.weekNewcomers', color: 'var(--avatar-2)', values: this.weeks().map(w => w.newcomers) },
  ]);
}

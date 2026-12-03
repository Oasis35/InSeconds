import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BarChartComponent, BarChartSeries } from '../../../../ui/charts/bar-chart/bar-chart.component';
import { DayActivity, fillActivity, todayUtc } from '../../../domain/dashboard';
import { GAME_LAUNCH_DAY } from '../../../domain/stats';

/** Les jours montrés : les 30 derniers. */
const ACTIVITY_DAYS = 30;

/**
 * Activité des 30 derniers jours : un graphique en barres de la façade `ui/charts` (violet : les autres joueurs), un point par jour, les jours
 * sans partie à zéro. Un toucher sur la colonne d un jour la choisit (un raccourci : les colonnes sont fines sur téléphone, le sélecteur de jour reste le moyen sûr) (la barre du jour affiché est en clair) ; aria-label et tableau de repli
 * viennent du composant de graphique.
 */
@Component({
  selector: 'app-dashboard-activity',
  imports: [TranslatePipe, BarChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-(--radius-card) p-4 flex flex-col gap-3" style="background:var(--bg-surface)" data-testid="dashboard-activity">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-sm font-semibold" style="color:var(--text-muted)">{{ 'admin.dashboard.activity30d' | translate }}</h2>
        <p class="text-xs" style="color:var(--text-faint)">
          {{ 'admin.dashboard.total' | translate }} <span class="font-medium" style="color:var(--text-hi)">{{ total() }}</span> -
          {{ 'admin.dashboard.peak' | translate }} <span class="font-medium" style="color:var(--text-hi)">{{ peak() }}</span>{{ 'admin.dashboard.perDay' | translate }}
        </p>
      </div>
      @if (peak() === 0) {
        <p class="text-sm" style="color:var(--text-muted)">{{ 'admin.dashboard.noCompletedInPeriod' | translate }}</p>
      } @else {
        <app-bar-chart [labels]="labels()" [series]="series()" [ariaLabel]="'admin.dashboard.activityChartLabel'"
          [highlightIndex]="selectedIndex()" (indexSelected)="pick($event)" />
      }
    </div>
  `,
})
export class DashboardActivityComponent {
  readonly activity = input.required<readonly DayActivity[]>();
  readonly selectedDay = input.required<string | null>();
  readonly total = input.required<number>();
  readonly peak = input.required<number>();

  readonly daySelected = output<string>();

  private readonly days = computed(() => fillActivity(this.activity(), ACTIVITY_DAYS, todayUtc(new Date()), GAME_LAUNCH_DAY));
  protected readonly labels = computed(() => this.days().map(d => `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}`));
  protected readonly series = computed<BarChartSeries[]>(() => [
    { labelKey: 'admin.dashboard.players', color: 'var(--color-violet)', values: this.days().map(d => d.playerCount) },
  ]);
  protected readonly selectedIndex = computed(() => {
    const index = this.days().findIndex(d => d.day === this.selectedDay());
    return index < 0 ? null : index;
  });

  protected pick(index: number): void {
    const day = this.days()[index]?.day;
    if (day) this.daySelected.emit(day);
  }
}

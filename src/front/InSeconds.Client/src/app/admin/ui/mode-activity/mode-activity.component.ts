import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { BarChartComponent, BarChartSeries } from '../../../ui/charts/bar-chart/bar-chart.component';
import { DEFAULT_MODE_PERIOD, MODE_PERIODS, ModeActivity, daysOfPeriod, gamesBars, modeFigures } from '../../domain/mode-activity';
import { StatsPeriodComponent } from '../stats/stats-period/stats-period.component';

interface Figure {
  id: string;
  value: string;
  labelKey: string;
  noteKey?: string;
  note?: string;
}

/**
 * La fréquentation d'un mode, en tête de sa page : aujourd'hui (le jour monte encore), puis une période de jours terminés avec ses parties en
 * barres (violet : les joueurs). Les joueurs d'une période se disent par jour : un total compterait plusieurs fois qui revient. Le contenu projeté
 * (qui est à bord du live) se place au-dessus d'« Aujourd'hui ».
 */
@Component({
  selector: 'app-mode-activity',
  imports: [TranslatePipe, BarChartComponent, StatsPeriodComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:items-start' },
  template: `
    <div class="flex min-w-0 flex-col gap-4">
      <ng-content />
      <div class="flex min-w-0 flex-col gap-3 rounded-(--radius-card) bg-(--bg-surface) p-4" data-testid="mode-today">
        <h2 class="text-sm font-semibold text-(--text-muted)">{{ 'admin.activity.today' | translate }}</h2>
        <div class="grid grid-cols-3 gap-3">
          @for (figure of today(); track figure.id) {
            <div class="min-w-0" [attr.data-testid]="'today-' + figure.id">
              <p class="text-2xl font-bold leading-tight tabular-nums text-(--text-hi)">{{ figure.value }}</p>
              <p class="text-xs text-(--text-light)">{{ figure.labelKey | translate }}</p>
            </div>
          }
        </div>
      </div>
    </div>

    <div class="flex min-w-0 flex-col gap-3 rounded-(--radius-card) bg-(--bg-surface) p-4" data-testid="mode-period">
      <app-stats-period [period]="period()" [periods]="periods" (periodSelected)="period.set($event)" />
      <div class="grid grid-cols-3 gap-3">
        @for (figure of figures(); track figure.id) {
          <div class="min-w-0" [attr.data-testid]="'period-' + figure.id">
            <p class="text-2xl font-bold leading-tight tabular-nums text-(--text-hi)">{{ figure.value }}</p>
            <p class="text-xs text-(--text-light)">{{ figure.labelKey | translate }}</p>
            @if (figure.noteKey) {
              <p class="text-xs tabular-nums text-(--text-muted)">{{ figure.noteKey | translate: { count: figure.note } }}</p>
            }
          </div>
        }
      </div>
      @if (bars().length > 0) {
        <h2 class="text-xs text-(--text-muted)" data-testid="mode-chart-title">{{ chartTitleKey() | translate }}</h2>
        <app-bar-chart [labels]="labels()" [series]="series()" [ariaLabel]="chartTitleKey()" />
      }
    </div>
  `,
})
export class ModeActivityComponent {
  readonly activity = input.required<ModeActivity>();
  /** Clé i18n du troisième chiffre (défis créés, réponses) ; sa forme au singulier porte la même clé suivie de `One`. */
  readonly extraLabelKey = input.required<string>();
  readonly lang = input('fr');

  protected readonly periods = MODE_PERIODS;
  protected readonly period = signal(DEFAULT_MODE_PERIOD);

  private readonly days = computed(() => daysOfPeriod(this.activity().days, this.period()));
  private readonly chart = computed(() => gamesBars(this.days()));
  protected readonly bars = computed(() => this.chart().bars);
  protected readonly chartTitleKey = computed(() => (this.chart().byMonth ? 'admin.activity.gamesByMonth' : 'admin.activity.gamesByDay'));
  protected readonly labels = computed(() => this.bars().map(b => b.label));
  protected readonly series = computed<BarChartSeries[]>(() => [{ labelKey: 'admin.activity.games', color: 'var(--color-violet)', values: this.bars().map(b => b.games) }]);

  protected readonly today = computed<Figure[]>(() => {
    const { games, players, extra } = this.activity().today;
    return [
      { id: 'games', value: this.format(games), labelKey: this.plural('admin.activity.games', games) },
      { id: 'players', value: this.format(players), labelKey: this.plural('admin.activity.players', players) },
      { id: 'extra', value: this.format(extra), labelKey: this.plural(this.extraLabelKey(), extra) },
    ];
  });

  protected readonly figures = computed<Figure[]>(() => {
    const { games, finished, playersPerDay, extra } = modeFigures(this.days());
    return [
      { id: 'games', value: this.format(games), labelKey: this.plural('admin.activity.games', games), ...(finished === null ? {} : { noteKey: this.plural('admin.activity.finished', finished), note: this.format(finished) }) },
      { id: 'players', value: this.format(playersPerDay), labelKey: 'admin.activity.playersPerDay' },
      { id: 'extra', value: this.format(extra), labelKey: this.plural(this.extraLabelKey(), extra) },
    ];
  });

  private plural(key: string, value: number): string {
    return new Intl.PluralRules(this.lang()).select(value) === 'one' ? `${key}One` : key;
  }

  private format(value: number): string {
    return new Intl.NumberFormat(this.lang(), { maximumFractionDigits: 1 }).format(value);
  }
}

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { BarChartComponent, BarChartSeries } from '../../../../ui/charts/bar-chart/bar-chart.component';
import { formatSeconds } from '../../../../ui/format/format-seconds';
import { StatsAnswers, percentOf } from '../../../domain/stats';

/** Les réponses de la période : part d'artistes et de titres trouvés, et combien de réponses à chaque palier d'écoute. */
@Component({
  selector: 'app-stats-answers',
  imports: [TranslatePipe, BarChartComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (answers().total > 0) {
      <div class="flex flex-col gap-3" data-testid="stats-answers">
        <div class="grid grid-cols-3 gap-2 text-center">
          @for (tile of tiles(); track tile.labelKey) {
            <div class="rounded-lg py-2" style="background:var(--bg-surface)">
              <div class="text-xl font-semibold tabular-nums" [style.color]="tile.color">{{ tile.percent }} %</div>
              <div class="text-xs" style="color:var(--text-muted)">{{ tile.labelKey | translate }}</div>
            </div>
          }
        </div>
        <app-bar-chart data-testid="listened-tiers" [labels]="tierLabels()" [series]="tierSeries()" ariaLabel="admin.stats.listenedTitle" />
      </div>
    }
  `,
})
export class StatsAnswersComponent {
  readonly answers = input.required<StatsAnswers>();

  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange.pipe(map(event => event.lang)), { initialValue: this.translate.getCurrentLang() ?? 'fr' });

  /** Un palier d'écoute par barre, en cyan (le temps) : combien de réponses sont tombées à ce palier. */
  protected readonly tierLabels = computed(() => this.answers().byListened.map(b => formatSeconds(b.seconds, this.language())));
  protected readonly tierSeries = computed<BarChartSeries[]>(() =>
    [{ labelKey: 'admin.stats.listenedTitle', color: 'var(--color-accent-2)', values: this.answers().byListened.map(b => b.count) }]);

  protected readonly tiles = computed(() => {
    const a = this.answers();
    return [
      { labelKey: 'admin.stats.artistFound', percent: percentOf(a.artistFound, a.total) ?? 0, color: 'var(--color-success)' },
      { labelKey: 'admin.stats.titleFound', percent: percentOf(a.titleFound, a.total) ?? 0, color: 'var(--color-accent-2)' },
    ];
  });
}

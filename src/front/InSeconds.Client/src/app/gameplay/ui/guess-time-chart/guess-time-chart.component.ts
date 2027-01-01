import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { formatSeconds } from '../../../ui/format/format-seconds';
import { GuessBucket } from '../../domain/round-result';

interface Bar {
  key: string;
  label: string;
  count: number;
  highlighted: boolean;
  height: string;
  barColor: string;
  labelColor: string;
}

const BAR_MAX_PX = 32;
const HIGHLIGHT = 'var(--color-accent-3)';
const DURATION_BAR = 'var(--color-violet)';
const NOT_FOUND_BAR = 'var(--color-fail)';
const FAINT = 'var(--text-faint)';
const MUTED = 'var(--text-muted)';
const WIDE_BAR = 'rgb(var(--rgb-violet) / 0.5)';

/**
 * L'histogramme « en combien de temps les autres ont trouvé » : une barre par palier d'écoute
 * (joueurs qui ont trouvé à ce palier, en nombre ou en pourcentage : seules les hauteurs relatives comptent) et une barre « ✗ » pour
 * ceux qui n'ont pas trouvé. La colonne
 * du joueur est surlignée. Purement présentationnel.
 */
@Component({
  selector: 'app-guess-time-chart',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div data-testid="guess-time-chart" class="mx-auto" [style.max-width.px]="wide() ? null : 280">
      <div class="flex items-end" [class.gap-1]="!wide()" [class.gap-1.5]="wide()" [style.height.px]="(showCounts() ? 48 : 36)">
        @for (bar of bars(); track bar.key) {
          <div class="flex-1 flex flex-col items-center justify-end gap-0.5 h-full"
               [attr.data-bucket]="bar.key" [attr.data-highlight]="bar.highlighted ? 'true' : null">
            @if (showCounts()) {
              <span class="text-[10px] leading-none tabular-nums whitespace-nowrap" data-testid="bar-count"
                    [style.color]="bar.labelColor">{{ bar.count }}{{ countSuffix() }}</span>
            }
            <div data-motion="chart-bar" [class.rounded-full]="!wide()" [class.rounded-[3px]]="wide()" [class.w-full]="wide()" [style.width.px]="wide() ? null : 14" [style.height]="bar.height" [style.background]="bar.barColor"></div>
          </div>
        }
      </div>
      <div class="flex" [class.gap-1]="!wide()" [class.gap-1.5]="wide()" [class.mt-0.5]="!wide()" [class.mt-1]="wide()">
        @for (bar of bars(); track bar.key) {
          <span class="flex-1 text-center leading-none whitespace-nowrap" [class.text-xs]="wide()" [class.text-[10px]]="!wide()"
            [style.color]="bar.labelColor">{{ bar.label }}</span>
        }
      </div>
    </div>
  `,
})
export class GuessTimeChartComponent {
  /** Les comptes par palier, dans l'ordre croissant des durées. */
  readonly distribution = input.required<readonly GuessBucket[]>();
  /** Les joueurs qui n'ont pas trouvé : la barre « ✗ », tout à droite. */
  readonly notFoundCount = input(0);
  /** Surligne la barre de ce palier (la réponse du joueur). */
  readonly highlightDuration = input<number | null>(null);
  /** Surligne la barre « ✗ » (le joueur n'a pas trouvé). */
  readonly highlightNotFound = input(false);
  /** Écrit la valeur au-dessus de chaque barre : le nombre de joueurs (vue admin) ou leur part (page d'un jour passé, avec `countSuffix`). */
  readonly showCounts = input(false);
  /** Unité écrite après chaque valeur (« % » sur la page d'un jour passé). */
  readonly countSuffix = input('');
  /** La révélation : des barres sur toute la largeur et des durées en 12 px. */
  readonly wide = input(false);

  private readonly lang = inject(TranslateService).currentLang;

  protected readonly bars = computed<Bar[]>(() => {
    const lang = this.lang() ?? 'fr';
    const distribution = this.distribution();
    const notFound = this.notFoundCount();
    const highlightDuration = this.highlightDuration();
    const wide = this.wide();
    const max = Math.max(1, notFound, ...distribution.map(bucket => bucket.count));
    const height = (count: number) => (count === 0 ? '2px' : `${Math.max(4, Math.round((count / max) * BAR_MAX_PX))}px`);
    const durationBar = wide ? WIDE_BAR : DURATION_BAR;
    const faint = wide ? MUTED : FAINT;

    const bars: Bar[] = distribution.map(bucket => {
      const highlighted = highlightDuration !== null && bucket.durationSeconds === highlightDuration;
      return {
        key: `d${bucket.durationSeconds}`,
        label: formatSeconds(bucket.durationSeconds, lang),
        count: bucket.count,
        highlighted,
        height: height(bucket.count),
        barColor: highlighted ? HIGHLIGHT : durationBar,
        labelColor: highlighted ? HIGHLIGHT : faint,
      };
    });

    const notFoundHighlighted = this.highlightNotFound();
    const notFoundBar = wide ? WIDE_BAR : NOT_FOUND_BAR;
    bars.push({
      key: 'nf',
      label: '✗',
      count: notFound,
      highlighted: notFoundHighlighted,
      height: height(notFound),
      barColor: notFoundHighlighted ? HIGHLIGHT : notFoundBar,
      labelColor: notFoundHighlighted ? HIGHLIGHT : faint,
    });
    return bars;
  });
}

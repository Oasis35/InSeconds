import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, output, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { BarChartSpec, ChartHandle, mountBarChart } from '../chart';

/** Une série du graphique : son libellé (clé i18n), un token de couleur et une valeur par étiquette. */
export interface BarChartSeries {
  labelKey: string;
  color: string;
  /** Une valeur par étiquette ; `null` : pas de donnée (aucune barre, « - » dans le tableau lisible). */
  values: readonly (number | null)[];
}

/**
 * Graphique en barres (verticales, empilées ou côte à côte) de la façade `ui/charts`. Présentationnel : les couleurs sont des tokens
 * (`var(--color-…)`, une couleur = un sens, c'est à l'appelant de choisir), relus quand le thème change ; l'animation s'arrête en
 * mouvement réduit. Le graphique est une image (`ariaLabel`) doublée d'un tableau réservé aux lecteurs d'écran, qui dit toutes les valeurs.
 * Une légende s'écrit sous le graphique dès qu'il y a plusieurs séries.
 */
@Component({
  selector: 'app-bar-chart',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-2" data-testid="bar-chart">
      <div class="relative h-32 lg:h-40">
        <canvas #canvas role="img" [attr.aria-label]="ariaLabel() | translate" data-testid="bar-chart-canvas"></canvas>
      </div>
      @if (series().length > 1) {
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-(--text-muted)" data-testid="bar-chart-legend">
          @for (item of series(); track $index) {
            <span class="inline-flex items-center gap-1.5">
              <i class="inline-block w-2 h-2 rounded-sm" [style.background]="item.color"></i>{{ item.labelKey | translate }}
            </span>
          }
        </div>
      }
      <!-- sr-only sur une boîte, jamais sur le tableau : un tableau ignore la taille de 1 px et allongerait la page de toute sa hauteur. -->
      <div class="sr-only">
        <table data-testid="bar-chart-table">
          <caption>{{ ariaLabel() | translate }}</caption>
          <thead>
            <tr>
              <th scope="col"></th>
              @for (item of series(); track $index) {
                <th scope="col">{{ item.labelKey | translate }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (label of labels(); track $index; let row = $index) {
              <tr>
                <th scope="row">{{ label }}</th>
                @for (item of series(); track $index) {
                  <td>{{ item.values[row] ?? '-' }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
  `,
})
export class BarChartComponent {
  /** Les étiquettes de l'axe, déjà mises en forme (`24/11`, `0,5 s`). */
  readonly labels = input.required<readonly string[]>();
  readonly series = input.required<readonly BarChartSeries[]>();
  readonly stacked = input(false);
  /** Clé i18n de la description du graphique. */
  readonly ariaLabel = input.required<string>();
  /** Clé i18n de la ligne « total » de l'infobulle d'une barre empilée ; sans elle, pas de total. */
  readonly totalKey = input<string | null>(null);
  /** Le rang de la barre mise en avant (le jour choisi). */
  readonly highlightIndex = input<number | null>(null);
  /** Un toucher sur la colonne d'une étiquette : son rang. */
  readonly indexSelected = output<number>();

  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly language = toSignal(this.translate.onLangChange.pipe(map(event => event.lang)), { initialValue: null });
  private handle: ChartHandle | null = null;

  private readonly spec = computed<BarChartSpec>(() => {
    this.language();
    return {
      labels: this.labels(),
      stacked: this.stacked(),
      highlightIndex: this.highlightIndex(),
      onIndexClick: (index: number) => this.indexSelected.emit(index),
      totalLabel: this.totalKey() ? this.translate.instant(this.totalKey()!) : undefined,
      series: this.series().map(s => ({ label: this.translate.instant(s.labelKey), color: s.color, values: s.values })),
    };
  });

  constructor() {
    afterNextRender(() => {
      this.handle = mountBarChart(this.canvas().nativeElement, this.spec());
      const dark = matchMedia('(prefers-color-scheme: dark)');
      const onTheme = () => this.handle?.refreshTheme();
      dark.addEventListener('change', onTheme);
      this.destroyRef.onDestroy(() => {
        dark.removeEventListener('change', onTheme);
        this.handle?.destroy();
        this.handle = null;
      });
    });
    effect(() => {
      const spec = this.spec();
      this.handle?.update(spec);
    });
  }
}

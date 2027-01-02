import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { explainScore, fillBarsInTurn } from '../../../ui/motion/motion';
import { ScoreBreakdown } from '../../domain/score-breakdown';

/**
 * Ce que vaut le morceau, d'un coup d'œil, sous le score de la révélation : une barre (ce qui est gagné sur ce que le palier pouvait donner,
 * le reste en rouge quand quelque chose a été perdu), sa légende (« sur 850 pts possibles », ou « Maximum possible à 1 s » quand tout est gagné) et, toujours visibles quand
 * quelque chose a réduit les points, les pastilles de la cause (« ✕ Titre raté · ÷ 2 »). Tout est aligné à gauche, sous
 * le score ; les lignes se posent l'une après l'autre, puis le score du morceau descend jusqu'à son résultat.
 */
@Component({
  selector: 'app-score-breakdown',
  imports: [TranslatePipe, SecondsPipe, PointsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full' },
  template: `
    @if (breakdown(); as b) {
      <div class="flex flex-col items-start gap-1.5" data-testid="score-breakdown">
        <div class="w-full h-2 rounded-full overflow-hidden flex" [style.background]="reduced() ? 'color-mix(in srgb, var(--color-fail) 35%, transparent)' : 'var(--bg-inactive)'"
          role="img" [attr.aria-label]="'gameplay.round.breakdown.bar' | translate: { score: (b.score | appPoints), base: (b.base | appPoints) }"
          data-motion="breakdown-line" data-testid="breakdown-bar">
          <div data-motion="breakdown-fill" class="h-full bg-(--color-accent-3)" [style.width.%]="percent()"></div>
        </div>
        <p class="m-0 text-[13px] tabular-nums text-(--text-muted)" data-motion="breakdown-line" data-testid="breakdown-base">
          @if (reduced()) {
            {{ 'gameplay.round.breakdown.outOf' | translate: { points: (b.base | appPoints) } }}
          } @else {
            {{ 'gameplay.round.breakdown.max' | translate: { seconds: (b.seconds | appSeconds) } }}
          }
        </p>
        @if (reduced()) {
          <ul class="m-0 p-0 list-none flex flex-wrap gap-1.5" data-motion="breakdown-line" data-testid="breakdown-causes">
            @if (b.missed) {
              <li class="rounded-lg border px-2.5 py-1 text-[13px]" style="color:var(--color-fail);border-color:var(--color-fail)">
                <span aria-hidden="true">✕</span>
                {{ (b.missed === 'title' ? 'gameplay.round.breakdown.missedTitle' : 'gameplay.round.breakdown.missedArtist') | translate }}
                · {{ 'gameplay.round.breakdown.half' | translate }}
              </li>
            }
          </ul>
        }
      </div>
    }
  `,
})
export class ScoreBreakdownComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly breakdown = input.required<ScoreBreakdown | null>();

  /** Vrai quand quelque chose a réduit les points (un seul des deux trouvé). */
  protected readonly reduced = computed(() => {
    const b = this.breakdown();
    return b !== null && b.missed !== null;
  });
  /** La part gagnée du barème, en pourcentage de la barre. */
  protected readonly percent = computed(() => {
    const b = this.breakdown();
    return b && b.base > 0 ? Math.min(100, Math.max(0, (b.score / b.base) * 100)) : 0;
  });

  constructor() {
    afterRenderEffect(() => {
      if (!this.breakdown()) return;
      const all = (name: string) => Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>(`[data-motion="${name}"]`));
      explainScore(all('breakdown-line'));
      fillBarsInTurn(all('breakdown-fill'), 0.35);
    });
  }
}

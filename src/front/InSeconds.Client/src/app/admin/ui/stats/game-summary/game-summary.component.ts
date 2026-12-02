import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { completionRateColor } from '../../../domain/dashboard';
import { GameTotals } from '../../../domain/stats';

/**
 * Les parties de la période : commencées, taux de complétion et score médian (violet : les autres joueurs), puis la barre de leur issue
 * (terminées, abandonnées, inachevées, en cours) et les définitions écrites dessous. **Le taux dit son dénominateur** : terminées sur
 * commencées, les parties en cours exclues (elles peuvent encore se finir). Sans partie tranchée, « - » plutôt qu'un 0 % trompeur.
 */
@Component({
  selector: 'app-game-summary',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="rounded-(--radius-card) p-4 flex flex-col gap-3" style="background:var(--bg-surface)" data-testid="game-summary">
      <h2 class="text-sm font-semibold">{{ 'admin.game.summaryTitle' | translate: { days: days() } }}</h2>
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="game-started">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--text-hi)">{{ totals().started }}</p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.game.started' | translate }}</p>
        </div>
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="game-completion">
          <p class="text-2xl font-bold leading-tight tabular-nums" [style.color]="rateColor()">
            {{ totals().completionRate === null ? '-' : ('admin.game.rate' | translate: { rate: totals().completionRate }) }}
          </p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.game.completion' | translate }}</p>
        </div>
        <div class="rounded-lg py-2 px-1" style="background:var(--bg-inactive)" data-testid="game-median">
          <p class="text-2xl font-bold leading-tight tabular-nums" style="color:var(--color-violet)">{{ medianScore() ?? '-' }}</p>
          <p class="text-xs" style="color:var(--text-muted)">{{ 'admin.game.median' | translate }}</p>
        </div>
      </div>

      @if (totals().started > 0) {
        <div class="flex h-3 gap-0.5 rounded-full overflow-hidden" aria-hidden="true">
          @for (part of parts(); track part.key) {
            @if (part.count > 0) {
              <div [style.background]="part.color" [style.width.%]="part.percent"></div>
            }
          }
        </div>
        <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs" style="color:var(--text-muted)" data-testid="game-legend">
          @for (part of parts(); track part.key) {
            <span class="inline-flex items-center gap-1.5" [attr.data-testid]="'game-' + part.key">
              <i class="inline-block w-2 h-2 rounded-sm" [style.background]="part.color"></i>
              <span class="font-semibold tabular-nums" style="color:var(--text-hi)">{{ part.count }}</span> {{ ('admin.game.' + part.key) | translate }}
            </span>
          }
        </div>
      }

      <dl class="flex flex-col gap-1 text-xs" style="color:var(--text-muted)" data-testid="game-definitions">
        <div data-testid="game-rate-def">
          <dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.game.completion' | translate }} : </dt>
          <dd class="inline">
            @if (totals().completionRate === null) {
              {{ 'admin.game.rateNone' | translate }}
            } @else {
              {{ 'admin.game.rateDef' | translate: { completed: totals().completed, settled: totals().settled, pending: totals().pending } }}
            }
          </dd>
        </div>
        <div><dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.game.abandoned' | translate }} : </dt><dd class="inline">{{ 'admin.game.abandonedDef' | translate }}</dd></div>
        <div><dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.game.expired' | translate }} : </dt><dd class="inline">{{ 'admin.game.expiredDef' | translate }}</dd></div>
        <div><dt class="inline font-semibold" style="color:var(--text-light)">{{ 'admin.game.pending' | translate }} : </dt><dd class="inline">{{ 'admin.game.pendingDef' | translate }}</dd></div>
      </dl>
    </div>
  `,
})
export class GameSummaryComponent {
  readonly totals = input.required<GameTotals>();
  /** La médiane des scores des parties terminées de la période ; `null` sans partie terminée. */
  readonly medianScore = input<number | null>(null);
  readonly days = input.required<number>();

  protected readonly rateColor = computed(() => {
    const rate = this.totals().completionRate;
    return rate === null ? 'var(--text-muted)' : completionRateColor(rate);
  });

  /** Les issues, dans l'ordre de la barre : vert (fini), jaune (abandonné), rouge (inachevé), neutre (en cours). */
  protected readonly parts = computed(() => {
    const t = this.totals();
    const part = (key: string, count: number, color: string) => ({ key, count, color, percent: t.started === 0 ? 0 : (count / t.started) * 100 });
    return [
      part('completed', t.completed, 'var(--color-success)'),
      part('abandoned', t.abandoned, 'var(--color-warn)'),
      part('expired', t.expired, 'var(--color-fail)'),
      part('pending', t.pending, 'var(--text-slate)'),
    ];
  });
}

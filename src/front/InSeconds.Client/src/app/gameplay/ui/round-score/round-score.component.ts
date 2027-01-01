import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ScoreBreakdown } from '../../domain/score-breakdown';
import { DeezerBadgeComponent } from '../deezer-badge/deezer-badge.component';
import { ScoreBreakdownComponent } from '../score-breakdown/score-breakdown.component';
import { ScoreCountComponent } from '../score-count/score-count.component';

/**
 * Ce que la révélation montre des points du morceau (partagé par les modes) : les points à gauche, le badge Deezer à leur droite, puis d'où
 * viennent les points (le barème du palier, la moitié ou la seconde tentative qui les réduit). Un score entier monte de 0 quand la pochette se pose ; un score réduit part du barème et descend jusqu'à son résultat.
 */
@Component({
  selector: 'app-round-score',
  imports: [TranslatePipe, DeezerBadgeComponent, ScoreBreakdownComponent, ScoreCountComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col items-start gap-2' },
  template: `
    <div class="w-full flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
      <p data-testid="round-score" class="tabular-nums"
         style="font-family:var(--font-score);font-size:2.2rem;font-weight:900;line-height:0.95;letter-spacing:-0.02em"
         [style.color]="score() > 0 ? 'var(--text-hi)' : 'var(--text-muted)'">
        +<app-score-count [value]="score()" [from]="countFrom()" [delay]="breakdown() ? (countFrom() > 0 ? 1000 : 450) : 0" />
        <span class="text-sm font-normal" style="font-family:var(--font-body);letter-spacing:0;color:var(--text-muted)"> {{ 'gameplay.round.points' | translate }}</span>
      </p>
      <div class="inline-flex items-center justify-center rounded-xl px-2.5 shrink-0"
           style="height:30px;background:var(--bg-surface);border:1px solid var(--border-medium)">
        <app-deezer-badge [deezerTrackId]="deezerTrackId() ?? undefined" width="98" height="14" [lang]="lang()" />
      </div>
    </div>
    <app-score-breakdown [breakdown]="breakdown()" />
  `,
})
export class RoundScoreComponent {
  readonly score = input.required<number>();
  readonly breakdown = input.required<ScoreBreakdown | null>();
  /** La langue du badge Deezer (la page la lit, `ui` ne connaît pas `core`). */
  readonly lang = input.required<'fr' | 'en'>();
  readonly deezerTrackId = input<number | null>(null);
  /** Des points entiers montent de 0 ; des points réduits partent du barème du palier, que les lignes expliquent, et descendent. */
  protected readonly countFrom = computed(() => {
    const b = this.breakdown();
    return b && b.base > b.score ? b.base : 0;
  });
}

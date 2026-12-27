import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { LivePlayer, LiveTrip } from '../../domain/live-state';
import { LiveRidersComponent } from '../live-riders/live-riders.component';
import { LiveStandings } from '../../domain/live-standings';
import { LiveStandingsComponent } from '../live-standings/live-standings.component';
import { RecordOutcome } from '../../domain/record-outcome';

/** La fin d'un trajet : le total, l'écart à son record, une barre par morceau, la meilleure partie de chacun (sinon avec qui il l'a joué) et les temps moyens (de quoi régler le mode pendant le test). */
@Component({
  selector: 'app-live-trip-end',
  imports: [TranslatePipe, PointsPipe, SecondsPipe, LiveRidersComponent, LiveStandingsComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex w-full flex-col items-center gap-4 text-center' },
  template: `
    <h1 class="text-3xl font-extrabold text-(--text-hi)" style="font-family:var(--font-display)">{{ 'live.end.title' | translate }}</h1>
    <p class="text-[76px] font-extrabold leading-none tabular-nums text-(--color-accent-3)" style="font-family:var(--font-score)" data-testid="live-total">{{ trip().totalScore | appPoints }}</p>
    @if (outcome(); as o) {
      <p [class]="o.kind === 'below' ? 'text-(--text-light)' : 'font-semibold text-(--text-hi)'" data-testid="live-record-outcome" [attr.data-kind]="o.kind">
        {{ 'live.end.' + o.kind | translate: { points: (o.gap | appPoints) } }}
      </p>
    }
    <ul class="flex h-24 w-full items-end gap-2.5" [attr.aria-label]="'live.end.bars' | translate">
      @for (bar of bars(); track $index) {
        <li class="flex h-full flex-1 flex-col items-center justify-end gap-1.5" data-testid="live-bar">
          <span class="text-[13px] font-semibold tabular-nums" [class]="bar.score > 0 ? 'text-(--text-hi)' : 'text-(--text-muted)'">{{ bar.score | appPoints }}</span>
          <span class="w-full rounded-[4px]" [class]="bar.score > 0 ? 'bg-(--color-accent-3)' : 'bg-(--border-neutral)'" [style.height.px]="bar.height" aria-hidden="true"></span>
        </li>
      }
    </ul>
    @if (standings(); as s) {
      @if (s.group || s.everyone) {
        <app-live-standings class="w-full pt-1" [standings]="s" />
      } @else if (companions().length) {
        <app-live-riders class="w-full" idle="playedWith" [riders]="companions()" />
      }
    }
    @if (trip().averageAnswerSeconds !== null) {
      <p class="text-sm tabular-nums text-(--text-light)" data-testid="live-averages">
        {{ 'live.end.answer' | translate }} <b class="text-(--color-accent-2)">{{ trip().averageAnswerSeconds! | appSeconds }}</b>
        @if (trip().averageWaitSeconds !== null) {
          · {{ 'live.end.wait' | translate }} <b class="text-(--color-accent-2)">{{ trip().averageWaitSeconds! | appSeconds }}</b>
        }
        {{ 'live.end.average' | translate }}
      </p>
    }
  `,
})
export class LiveTripEndComponent {
  readonly trip = input.required<LiveTrip>();
  readonly outcome = input<RecordOutcome | null>(null);
  /** `null` tant qu'ils ne sont pas lus : rien ne se montre pour disparaître aussitôt. */
  readonly standings = input<LiveStandings | null>(null);
  /** Ceux avec qui il l'a joué ; vide seul. */
  readonly companions = input<readonly LivePlayer[]>([]);
  /** Le plus haut score d'un morceau : la barre pleine. */
  readonly maxScore = input.required<number>();

  protected readonly bars = computed(() => this.trip().stops.map(({ score }) => ({ score, height: Math.max(3, Math.round((66 * score) / Math.max(1, this.maxScore()))) })));
}

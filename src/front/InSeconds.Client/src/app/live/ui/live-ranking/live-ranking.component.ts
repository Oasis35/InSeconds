import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { otherOutcome } from '../../domain/live-state';
import { RankedPlayer, shortRanking } from '../../domain/track-ranking';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';

/** Le classement du morceau, une ligne par joueur : sa place, son rond, ses points et son écoute. Les premiers, le joueur et ses amis ; les autres en nombre. */
@Component({
  selector: 'app-live-ranking',
  imports: [TranslatePipe, PointsPipe, SecondsPipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ol class="flex flex-col gap-2.5 text-[15px]" [attr.aria-label]="'live.others.heading' | translate" data-testid="live-others">
      @for (row of rows(); track $index) {
        @if (row.line; as line) {
          <li class="flex items-center gap-2.5" [attr.data-testid]="line.you ? 'live-you' : 'live-other'" [attr.data-outcome]="line.outcome">
            <span class="w-5.5 shrink-0 text-right font-semibold tabular-nums text-(--text-muted)" data-testid="live-rank">{{ line.rank }}</span>
            <app-live-avatar [name]="line.player.pseudo" [you]="line.you" [friend]="line.player.friend" [filled]="line.player.done" [size]="36" />
            <span class="flex min-w-0 flex-1 flex-col text-left leading-tight">
              <b class="truncate text-(--text-hi)">{{ line.you ? ('live.you' | translate) : line.player.pseudo }}</b>
              @if (!line.you && line.player.reaction; as reaction) {
                <span class="whitespace-nowrap" [class]="line.player.friend ? 'text-(--color-violet)' : 'text-(--text-muted)'" data-testid="live-other-reaction">{{ 'live.reactions.' + reaction | translate }}</span>
              }
            </span>
            <span class="flex shrink-0 flex-col text-right leading-tight tabular-nums text-(--text-muted)">
              @if (line.player.done) {
                <b class="text-(--text-hi)" data-testid="live-points">{{ line.player.score | appPoints }}</b>
              }
              <span>{{ 'live.others.' + line.outcome | translate: { duration: (line.player.listenedSeconds | appSeconds) } }}</span>
            </span>
          </li>
        } @else {
          <li class="pl-8 text-left text-(--text-muted)" data-testid="live-others-hidden">{{ 'live.others.hidden' | translate: { n: row.hidden } }}</li>
        }
      }
    </ol>
  `,
})
export class LiveRankingComponent {
  readonly ranking = input.required<readonly RankedPlayer[]>();

  protected readonly rows = computed(() => shortRanking(this.ranking()).map(row =>
    ('hidden' in row ? { hidden: row.hidden, line: null } : { hidden: 0, line: { ...row, outcome: otherOutcome(row.player) } })));
}

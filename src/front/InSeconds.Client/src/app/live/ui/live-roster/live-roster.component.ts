import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LivePlayer } from '../../domain/live-state';
import { shorten } from '../../domain/track-ranking';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';

/** Les lignes qui tiennent à côté du jeu sans défiler. */
const TOP = 8;

/** Qui est là avant que le morceau parte, un joueur par ligne, les amis d'abord (écran large). */
@Component({
  selector: 'app-live-roster',
  imports: [TranslatePipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <h2 class="pb-3 text-xl font-bold text-(--text-hi)" style="font-family:var(--font-display)">{{ 'live.roster' | translate }}</h2>
    <ul class="flex flex-col gap-2.5 text-[15px]" data-testid="live-roster">
      @if (you()) {
        <li class="flex items-center gap-2.5"><app-live-avatar [you]="true" [filled]="true" [size]="36" /><b class="text-(--text-hi)">{{ 'live.you' | translate }}</b></li>
      }
      @for (row of rows(); track row.key) {
        @if (row.player; as player) {
          <li class="flex items-center gap-2.5"><app-live-avatar [name]="player.pseudo" [friend]="player.friend" [size]="36" /><b class="min-w-0 truncate text-(--text-hi)">{{ player.pseudo }}</b></li>
        } @else {
          <li class="text-(--text-muted)">{{ 'live.others.hidden' | translate: { n: row.hidden } }}</li>
        }
      } @empty {
        <li class="text-(--text-muted)">{{ 'live.riders.alone' | translate }}</li>
      }
    </ul>
  `,
})
export class LiveRosterComponent {
  readonly riders = input.required<readonly LivePlayer[]>();
  /** Il a rejoint : « Toi » ouvre la liste. */
  readonly you = input(false);

  protected readonly rows = computed(() => shorten(this.riders(), TOP, rider => rider.friend).map((row, i) =>
    ('hidden' in row ? { key: `hidden-${i}`, hidden: row.hidden, player: null } : { key: `p:${row.pseudo}`, hidden: 0, player: row })));
}

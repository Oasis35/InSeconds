import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { LiveOther, otherOutcome } from '../../domain/live-state';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';

/** Les joueurs du morceau, une ligne chacun, lui d'abord : le rond plein une fois qu'il a fini. Ni score, ni classement. */
@Component({
  selector: 'app-live-others',
  imports: [TranslatePipe, SecondsPipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ul class="flex flex-col gap-2.5 text-[15px]" [attr.aria-label]="'live.others.heading' | translate" data-testid="live-others">
      @for (line of lines(); track $index) {
        <li class="flex items-center gap-2.5" [attr.data-testid]="line.you ? 'live-you' : 'live-other'" [attr.data-outcome]="line.outcome">
          <app-live-avatar [name]="line.player.pseudo" [you]="line.you" [filled]="line.player.done" [size]="36" />
          <span class="flex min-w-0 flex-1 flex-col text-left leading-tight">
            <b class="truncate text-(--text-hi)">{{ line.you ? ('live.you' | translate) : line.player.pseudo }}</b>
            @if (!line.you && line.player.reaction; as reaction) {
              <span class="whitespace-nowrap text-(--color-violet)" data-testid="live-other-reaction">{{ 'live.reactions.' + reaction | translate }}</span>
            }
          </span>
          <span class="max-w-[50%] text-right leading-tight" [class]="line.found ? 'text-(--text-hi)' : 'text-(--text-muted)'">
            {{ 'live.others.' + line.outcome | translate: { duration: (line.player.listenedSeconds | appSeconds) } }}
          </span>
        </li>
      }
    </ul>
  `,
})
export class LiveOthersComponent {
  /** Le joueur lui-même, en tête de liste. */
  readonly you = input.required<LiveOther>();
  readonly others = input.required<readonly LiveOther[]>();

  protected readonly lines = computed(() => [this.you(), ...this.others()].map((player, i) => {
    const outcome = otherOutcome(player);
    return { player, you: i === 0, outcome, found: outcome !== 'searching' && outcome !== 'missed' };
  }));
}

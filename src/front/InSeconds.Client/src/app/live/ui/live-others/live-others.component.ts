import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { LiveOther, otherOutcome } from '../../domain/live-state';

/** Les autres joueurs du morceau, une ligne chacun : violet, le point plein une fois qu'il a fini. Ni score, ni classement. */
@Component({
  selector: 'app-live-others',
  imports: [TranslatePipe, SecondsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <ul class="flex flex-col gap-3 text-[15px]" [attr.aria-label]="'live.others.heading' | translate" data-testid="live-others">
      @for (line of lines(); track line.other.pseudo) {
        <li class="flex items-center gap-2.5" data-testid="live-other" [attr.data-outcome]="line.outcome">
          <span class="size-2.5 shrink-0 rounded-full border-2 border-(--color-violet)" [class.bg-(--color-violet)]="line.other.done" aria-hidden="true"></span>
          <span class="flex min-w-0 flex-col text-left">
            <b class="truncate text-(--text-hi)">{{ line.other.pseudo }}</b>
            @if (line.other.reaction) {
              <span class="text-(--color-violet)" data-testid="live-other-reaction">{{ 'live.reactions.' + line.other.reaction | translate }}</span>
            }
          </span>
          <span class="ml-auto shrink-0" [class]="line.found ? 'text-(--text-hi)' : 'text-(--text-muted)'">
            {{ 'live.others.' + line.outcome | translate: { duration: (line.other.listenedSeconds | appSeconds) } }}
          </span>
        </li>
      }
    </ul>
  `,
})
export class LiveOthersComponent {
  readonly others = input.required<readonly LiveOther[]>();

  protected readonly lines = computed(() => this.others().map(other => {
    const outcome = otherOutcome(other);
    return { other, outcome, found: outcome !== 'searching' && outcome !== 'missed' };
  }));
}

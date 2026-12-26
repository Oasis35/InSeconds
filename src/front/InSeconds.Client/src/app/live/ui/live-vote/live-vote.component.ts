import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { LIVE_VOTES, LiveVote } from '../../domain/live-state';

/** « Ce morceau : Encore / Moins souvent », après sa réponse ; le choix fait est cerclé d'ambre, et se change. */
@Component({
  selector: 'app-live-vote',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap items-center justify-center gap-2" role="group" aria-labelledby="live-vote-heading" data-testid="live-vote">
      <span id="live-vote-heading" class="text-center text-[15px] max-[380px]:w-full text-(--text-muted)">{{ 'live.vote.heading' | translate }}</span>
      @for (vote of votes; track vote) {
        <button appButton type="button" size="sm" class="min-h-11!" [variant]="chosen() === vote ? 'accent' : 'neutral'"
          [attr.aria-pressed]="chosen() === vote" [attr.data-testid]="'live-vote-' + vote" (click)="cast.emit(vote)">
          {{ 'live.vote.' + vote | translate }}
        </button>
      }
    </div>
  `,
})
export class LiveVoteComponent {
  readonly chosen = input<LiveVote | null>(null);
  readonly cast = output<LiveVote>();

  protected readonly votes = LIVE_VOTES;
}

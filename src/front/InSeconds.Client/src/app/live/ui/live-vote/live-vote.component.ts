import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { LIVE_VOTES, LiveVote } from '../../domain/live-state';

/** « Encore / Moins souvent », sur ce morceau, après sa réponse ; le choix fait est cerclé d'ambre, et se change. */
@Component({
  selector: 'app-live-vote',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (titled()) {
      <p class="pb-2 text-center text-[15px] text-(--text-muted)" data-testid="live-vote-title">{{ 'live.vote.heading' | translate }}</p>
    }
    <div class="flex flex-wrap items-center justify-center gap-2" role="group" [attr.aria-label]="'live.vote.heading' | translate" data-testid="live-vote">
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
  /** Seul sur le morceau, aucune réaction ne précède : le vote dit alors sur quoi il porte. */
  readonly titled = input(false);
  readonly cast = output<LiveVote>();

  protected readonly votes = LIVE_VOTES;
}

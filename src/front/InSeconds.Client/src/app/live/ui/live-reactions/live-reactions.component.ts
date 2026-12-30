import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { LIVE_REACTIONS, LiveReaction } from '../../domain/live-state';

/** Trois réactions à envoyer après sa réponse ; la choisie est cerclée d'ambre (c'est le geste du joueur). */
@Component({
  selector: 'app-live-reactions',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex flex-wrap justify-center gap-2 lg:justify-start lg:max-xl:gap-1.5" role="group" [attr.aria-label]="'live.reactions.heading' | translate" data-testid="live-reactions">
      @for (reaction of reactions; track reaction) {
        <button appButton type="button" size="sm" class="min-h-11! lg:max-xl:px-2.5!" [variant]="chosen() === reaction ? 'accent' : 'neutral'"
          [attr.aria-pressed]="chosen() === reaction" [attr.data-testid]="'live-react-' + reaction" (click)="react.emit(reaction)">
          {{ 'live.reactions.' + reaction | translate }}
        </button>
      }
    </div>
  `,
})
export class LiveReactionsComponent {
  readonly chosen = input<LiveReaction | null>(null);
  readonly react = output<LiveReaction>();

  protected readonly reactions = LIVE_REACTIONS;
}

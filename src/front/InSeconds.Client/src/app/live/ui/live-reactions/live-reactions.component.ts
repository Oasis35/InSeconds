import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LIVE_REACTIONS, LiveReaction } from '../../domain/live-state';

/** Trois réactions à envoyer après sa réponse ; la choisie est cerclée de violet (les autres joueurs la voient). */
@Component({
  selector: 'app-live-reactions',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex justify-center gap-2" role="group" [attr.aria-label]="'live.reactions.heading' | translate" data-testid="live-reactions">
      @for (reaction of reactions; track reaction) {
        <button type="button" class="min-h-11 rounded-full border-2 px-4 text-[15px] font-semibold touch-manipulation text-(--text-hi)"
          [class]="chosen() === reaction ? 'border-(--color-violet)' : 'border-(--bg-inactive)'"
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

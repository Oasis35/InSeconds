import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { land } from '../../../ui/motion/motion';
import { FoundStep } from '../../domain/live-board';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';
import { onArrival } from '../arrivals';

/**
 * « Trouvé en… » : les paliers d'écoute, à intervalles égaux, et chaque joueur posé sur celui où il a trouvé (écran large, après sa propre réponse).
 * Qui n'a rien trouvé n'y est pas : personne n'est montré en échec.
 */
@Component({
  selector: 'app-live-found-line',
  imports: [TranslatePipe, SecondsPipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block px-4' },
  template: `
    <p class="flex justify-between gap-3 pb-1.5 text-sm text-(--text-muted)">
      <span class="font-semibold text-(--text-light)">{{ 'live.found.heading' | translate }}</span>
      <span class="tabular-nums" data-testid="live-found-count">{{ (count() > 1 ? 'live.found.many' : count() ? 'live.found.one' : 'live.found.none') | translate: { n: count(), players: players() } }}</span>
    </p>
    <ol class="relative flex" data-testid="live-found">
      <li class="absolute inset-x-0 top-[34px] h-0.5 bg-(--color-accent-2) opacity-40" aria-hidden="true"></li>
      @for (step of steps(); track step.seconds) {
        <li class="flex min-w-0 flex-1 flex-col items-center" data-testid="live-found-step">
          <span class="flex h-8 items-end -space-x-1 xl:space-x-[3px]">
            @for (mark of step.marks; track mark.you ? 'you' : mark.more ? 'more' : mark.pseudo) {
              <app-live-avatar [name]="mark.more ? '+' + mark.more : mark.pseudo" [you]="mark.you" [friend]="mark.friend" [filled]="!mark.more" [size]="28"
                [attr.data-arrival]="step.seconds + ':' + (mark.you ? 'you' : mark.more ? 'more' : 'p:' + mark.pseudo)" />
              <span class="sr-only">{{ mark.you ? ('live.you' | translate) : mark.more ? ((mark.more > 1 ? 'live.riders.restMany' : 'live.riders.restOne') | translate: { n: mark.more }) : mark.pseudo }}</span>
            }
          </span>
          <span class="mt-px h-2 w-0.5 bg-(--color-accent-2)" aria-hidden="true"></span>
          <span class="pt-1 text-xs tabular-nums" [class]="step.you ? 'font-semibold text-(--color-accent-3)' : 'text-(--text-muted)'">{{ step.seconds | appSeconds }}</span>
        </li>
      }
    </ol>
  `,
})
export class LiveFoundLineComponent {
  readonly steps = input.required<readonly FoundStep[]>();
  /** Combien jouaient ce morceau, lui compris. */
  readonly players = input.required<number>();

  protected readonly count = computed(() => this.steps().reduce((sum, step) => sum + step.marks.reduce((n, mark) => n + (mark.more || 1), 0), 0));

  constructor() {
    onArrival(this.steps, avatars => land(avatars, 'above'), true);
  }
}

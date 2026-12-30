import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { land } from '../../../ui/motion/motion';
import { Reacted } from '../../domain/live-state';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';
import { onArrival } from '../arrivals';

/** Ce qui tient à côté du jeu ; les plus anciennes laissent la place. */
const MAX_LINES = 6;

/**
 * Les réactions au morceau, dans l'ordre où elles arrivent (écran large). Pendant qu'on cherche le suivant, celles du morceau précédent restent, dites comme
 * telles : celles du morceau en cours n'arrivent qu'après sa propre réponse.
 */
@Component({
  selector: 'app-live-feed',
  imports: [TranslatePipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex items-baseline justify-between gap-x-3 pb-3">
      @if (open() || shown().length) {
        <h2 class="text-xl font-bold text-(--text-hi)" style="font-family:var(--font-display)">{{ 'live.feed.heading' | translate }}</h2>
      }
      @if (feed().past && shown().length) {
        <p class="truncate text-[13px] text-(--text-muted) xl:text-[15px]" data-testid="live-feed-past">{{ 'live.feed.previous' | translate }}</p>
      }
    </div>
    <!-- La place de six réactions : les boutons dessous ne bougent pas quand il en arrive. -->
    <ul class="flex min-h-[228px] flex-col gap-3 text-[15px]" data-testid="live-feed">
      @for (line of shown(); track line.you ? 'you' : 'p:' + line.pseudo) {
        <li class="flex items-center gap-2.5" data-testid="live-feed-line" [attr.data-arrival]="(feed().past ? 'past:' : '') + (line.you ? 'you' : 'p:' + line.pseudo)">
          <app-live-avatar [name]="line.pseudo" [you]="line.you" [friend]="line.friend" [filled]="true" [size]="28" />
          <p class="min-w-0 truncate text-(--text-light)"><b class="text-(--text-hi)">{{ line.you ? ('live.you' | translate) : line.pseudo }}</b>&ngsp;{{ 'live.reactions.' + line.reaction | translate }}</p>
        </li>
      }
    </ul>
  `,
})
export class LiveFeedComponent {
  readonly reactions = input.required<readonly Reacted[]>();
  /** Le résultat du morceau est à l'écran : ses réactions remplacent celles du précédent. */
  readonly open = input.required<boolean>();

  protected readonly feed = linkedSignal<{ readonly open: boolean; readonly reactions: readonly Reacted[] }, { readonly past: boolean; readonly lines: readonly Reacted[] }>({
    source: () => ({ open: this.open(), reactions: this.reactions() }),
    computation: ({ open, reactions }, previous) => {
      const last = previous?.value;
      if (!open) return { past: true, lines: last?.lines ?? [] };
      const same = (a: Reacted) => (b: Reacted) => a.you === b.you && a.pseudo === b.pseudo;
      // Qui change d'avis garde sa ligne.
      const here = last && !last.past ? last.lines.flatMap(line => reactions.find(same(line)) ?? []) : [];
      return { past: false, lines: [...here, ...reactions.filter(r => !here.some(same(r)))] };
    },
  });
  protected readonly shown = computed(() => this.feed().lines.slice(-MAX_LINES));

  constructor() {
    onArrival(this.feed, lines => { if (!this.feed().past) land(lines, 'below'); });
  }
}

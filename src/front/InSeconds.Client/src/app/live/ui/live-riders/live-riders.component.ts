import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { RiderChanges } from '../../domain/live-state';

/** Qui est à bord, sur une ligne ; une arrivée ou un départ la remplace un instant, « a répondu » tant qu'on cherche. Violet : les autres joueurs. */
@Component({
  selector: 'app-live-riders',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block min-w-0' },
  template: `
    <p class="line-clamp-2 break-words text-center text-[15px] text-(--color-violet)" aria-live="polite" data-testid="live-riders">
      @if (line(); as line) {
        {{ line.key | translate: { names: line.names } }}
      }
    </p>
  `,
})
export class LiveRidersComponent {
  readonly riders = input.required<readonly string[]>();
  /** Ce qui vient de changer, à annoncer ; `null` le reste du temps. */
  readonly news = input<RiderChanges | null>(null);

  /** Qui a répondu au morceau en cours, tant qu'on cherche encore. */
  readonly answered = input<readonly string[]>([]);

  protected readonly line = computed(() => {
    const news = this.news();
    if (news?.joined.length) return say(news.joined.length > 1 ? 'live.riders.joinedMany' : 'live.riders.joinedOne', news.joined);
    if (news?.left.length) return say(news.left.length > 1 ? 'live.riders.leftMany' : 'live.riders.leftOne', news.left);
    if (this.answered().length) return say(this.answered().length > 1 ? 'live.riders.answeredMany' : 'live.riders.answeredOne', this.answered());
    return this.riders().length ? say('live.riders.aboard', this.riders()) : say('live.riders.alone', []);
  });
}

const say = (key: string, names: readonly string[]) => ({ key, names: names.join(', ') });

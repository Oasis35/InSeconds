import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Le rond d'un joueur : « Toi » en ambre, l'initiale d'un ami de groupe en violet, celle des autres en gris ; vide tant qu'il cherche, plein une fois qu'il a répondu. Décor : le texte à
 * côté dit la même chose aux lecteurs d'écran.
 */
@Component({
  selector: 'app-live-avatar',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'inline-flex shrink-0 items-center justify-center rounded-full border-2 text-[13px] font-bold leading-none', 'aria-hidden': 'true',
    '[class]': 'tone()', '[style.width.px]': 'size()', '[style.height.px]': 'size()', '[attr.data-filled]': 'filled()',
  },
  template: `{{ you() ? ('live.you' | translate) : initial() }}`,
})
export class LiveAvatarComponent {
  /** Son pseudo, ou « +3 » pour ceux qui ne tiennent pas ; sans effet pour « Toi ». */
  readonly name = input('');
  readonly you = input(false);
  readonly friend = input(false);
  readonly filled = input(false);
  readonly size = input(40);

  protected readonly initial = computed(() => (this.name().startsWith('+') ? this.name() : (Array.from(this.name())[0] ?? '').toUpperCase()));
  protected readonly tone = computed(() => {
    if (this.you()) return this.filled() ? 'border-(--color-accent-3) bg-(--color-accent-3) text-(--text-on-orange)' : 'border-(--color-accent-3) text-(--text-hi)';
    if (!this.friend()) return this.filled() ? 'border-transparent bg-(--text-faint) text-(--bg-page)' : 'border-(--text-faint) text-(--text-hi)';
    return this.filled() ? 'border-(--color-violet) bg-(--color-violet) text-(--bg-page)' : 'border-(--color-violet) text-(--text-hi)';
  });
}

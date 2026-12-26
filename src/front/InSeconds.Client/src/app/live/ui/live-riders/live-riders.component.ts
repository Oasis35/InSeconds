import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RiderChanges, joinNames } from '../../domain/live-state';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';

/** Au-delà, un dernier rond dit combien d'autres il y a : la rangée tient sur une ligne à 320 px. */
const MAX_AVATARS = 5;

/**
 * Qui est là : un rond par joueur, et une phrase violette dessous. Une arrivée ou un départ remplace la phrase un instant, « a répondu » tant qu'on
 * cherche (le rond de ceux-là est plein).
 */
@Component({
  selector: 'app-live-riders',
  imports: [TranslatePipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col items-center gap-2.5' },
  template: `
    @if (you() !== null || riders().length) {
      <div class="flex items-center justify-center gap-2" data-testid="live-avatars">
        @if (you(); as mine) {
          <app-live-avatar [you]="true" [filled]="mine === 'done'" />
        }
        @for (rider of shown(); track $index) {
          <app-live-avatar [name]="rider.name" [filled]="rider.done" />
        }
      </div>
    }
    <p class="line-clamp-2 max-w-full break-words text-center text-[15px] text-(--color-violet)" aria-live="polite" data-testid="live-riders">
      @if (line(); as line) {
        {{ line.key | translate: { names: names(line.names) } }}
      }
    </p>
  `,
})
export class LiveRidersComponent {
  private readonly translate = inject(TranslateService);

  readonly riders = input.required<readonly string[]>();
  /** Le rond « Toi » : vide (il cherche) ou plein (prêt, ou réponse envoyée) ; `null` quand il n'est pas dans la partie. */
  readonly you = input<'searching' | 'done' | null>(null);
  /** Ce qui vient de changer, à annoncer ; `null` le reste du temps. */
  readonly news = input<RiderChanges | null>(null);
  /** Qui a répondu au morceau en cours, tant qu'on cherche encore. */
  readonly answered = input<readonly string[]>([]);
  /** La phrase au repos : « Avec toi : … », « … jouent » (pas encore rejoint) ou « Jouée avec … » (partie finie). */
  readonly idle = input<'aboard' | 'playing' | 'playedWith'>('aboard');

  protected readonly shown = computed(() => {
    const riders = this.riders().map(name => ({ name, done: this.answered().includes(name) }));
    if (riders.length <= MAX_AVATARS) return riders;
    const hidden = riders.length - MAX_AVATARS + 1;
    return [...riders.slice(0, MAX_AVATARS - 1), { name: `+${hidden}`, done: false }];
  });

  protected readonly line = computed(() => {
    const news = this.news();
    if (news?.joined.length) return say('joined', news.joined);
    if (news?.left.length) return say('left', news.left);
    if (this.answered().length) return say('answered', this.answered());
    const riders = this.riders();
    if (this.idle() === 'playing') return riders.length ? say('playing', riders) : null;
    if (riders.length) return { key: `live.riders.${this.idle()}`, names: riders };
    return this.idle() === 'aboard' ? { key: 'live.riders.alone', names: [] } : null;
  });

  protected names(names: readonly string[]): string {
    return joinNames(names, this.translate.getCurrentLang() ?? 'fr');
  }
}

const say = (event: 'joined' | 'left' | 'answered' | 'playing', names: readonly string[]) => ({ key: `live.riders.${event}${names.length > 1 ? 'Many' : 'One'}`, names });

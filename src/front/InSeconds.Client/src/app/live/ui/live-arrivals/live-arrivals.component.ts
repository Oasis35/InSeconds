import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { land } from '../../../ui/motion/motion';
import { LivePlayer } from '../../domain/live-state';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';
import { onArrival } from '../arrivals';

/** Au-delà, un dernier rond compte les autres ; ses amis restent parmi ceux qu'on voit. */
const MAX_AVATARS = 7;

/**
 * Ceux qui ont déjà répondu, posés au-dessus du lecteur dans l'ordre où ils arrivent (écran large). Le fait seul, jamais s'ils ont trouvé ni en combien de
 * temps (piège 31). La hauteur est réservée dès le départ du morceau : le lecteur ne bouge pas.
 */
@Component({
  selector: 'app-live-arrivals',
  imports: [TranslatePipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex h-7 items-center gap-2.5 px-4 text-sm text-(--text-muted)' },
  template: `
    @if (shown().length) {
      <span class="flex gap-1" data-testid="live-arrivals">
        @for (player of shown(); track player.pseudo) {
          <app-live-avatar [name]="player.pseudo" [friend]="player.friend" [filled]="!player.pseudo.startsWith('+')" [size]="28" [attr.data-arrival]="player.pseudo" />
        }
      </span>
    }
    <p class="min-w-0 truncate" aria-live="polite" data-testid="live-arrivals-text">
      {{ (order().length > 1 ? 'live.arrivals.many' : order().length ? 'live.arrivals.one' : 'live.arrivals.none') | translate: { n: order().length, name: order()[0]?.pseudo } }}
    </p>
  `,
})
export class LiveArrivalsComponent {
  readonly answered = input.required<readonly LivePlayer[]>();

  /** Le serveur les donne par ordre alphabétique ; ici, qui était déjà là garde sa place. */
  protected readonly order = linkedSignal<readonly LivePlayer[], readonly LivePlayer[]>({
    source: this.answered,
    computation: (answered, previous) => {
      const here = previous?.value.filter(p => answered.some(a => a.pseudo === p.pseudo)) ?? [];
      return [...here, ...answered.filter(a => !here.some(p => p.pseudo === a.pseudo))];
    },
  });
  protected readonly shown = computed(() => {
    const order = this.order();
    if (order.length <= MAX_AVATARS) return order;
    const seen = new Set([...order.filter(p => p.friend), ...order.filter(p => !p.friend)].slice(0, MAX_AVATARS - 1));
    return [...order.filter(p => seen.has(p)), { pseudo: `+${order.length - MAX_AVATARS + 1}`, friend: false }];
  });

  constructor() {
    onArrival(this.shown, avatars => land(avatars, 'above'));
  }
}

import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';

/** Délai entre deux gerbes : tiré au hasard dans cette fourchette, pour que le rythme ne soit jamais le même ; resserré pour une courte fête. */
const GAP_MS = { calm: [450, 1300], quick: [140, 320] } as const;
/** Chaque gerbe éclate ailleurs, autour de son parent : décalage tiré dans ce ciel (en px), taille et tour de la gerbe au hasard. */
const SKY_X = 130;
const SKY_Y_UP = 14;
const SKY_Y_DOWN = 70;
/** Une gerbe vit 2,2 s ; la série s'arrête après ce nombre de gerbes : de vrais bouquets, pas une boucle sans fin. */
const SHOTS = { calm: 24, quick: 4 } as const;
const LIFETIME_MS = 2200;
const SPOKES = Array.from({ length: 20 }, (_, i) => ({ angle: i * 18, reach: 22 + (i % 3) * 9, tone: i % 3 }));

interface Shot {
  readonly id: number;
  readonly transform: string;
}

function randomBetween(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

function randomTransform(): string {
  const x = randomBetween(-SKY_X, SKY_X);
  const y = randomBetween(-SKY_Y_UP, SKY_Y_DOWN);
  return `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px) rotate(${randomBetween(0, 90).toFixed(0)}deg) scale(${randomBetween(0.8, 1.6).toFixed(2)})`;
}

/**
 * Une petite gerbe d'étincelles (vingt traits qui partent du centre de son parent, ambre et clair), à intervalles irréguliers :
 * vingt-quatre en une vingtaine de secondes (`calm`, le décor du Nouvel An), ou quatre coup sur coup (`quick`, un défi sans faute ou un jalon de série). Que des transformations CSS ; coupée quand le téléphone demande moins de mouvement.
 */
@Component({
  selector: 'app-sparkle-burst',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'sparkle-burst', 'aria-hidden': 'true', class: 'absolute inset-0 pointer-events-none' },
  template: `
    @for (shot of shots(); track shot.id) {
      <span class="shot" [style.transform]="shot.transform">
        @for (spoke of spokes; track spoke.angle) {
          <i class="sp" [attr.data-tone]="spoke.tone" [style.--a.deg]="spoke.angle" [style.--r.px]="spoke.reach"></i>
        }
      </span>
    }
  `,
  styles: `
    :host { display: block; overflow: visible; }
    .shot { position: absolute; left: 50%; top: 50%; width: 0; height: 0; }
    .sp {
      position: absolute; left: -1px; top: 0; width: 2px; height: 9px; border-radius: 1px; opacity: 0;
      transform-origin: 50% 0; animation: spark 2s cubic-bezier(0.15, 0.7, 0.3, 1) 1 forwards;
    }
    .sp[data-tone='0'] { background: var(--core-orange); }
    .sp[data-tone='1'] { background: rgb(var(--rgb-accent-3)); }
    .sp[data-tone='2'] { background: rgb(var(--rgb-text)); }
    @keyframes spark {
      0% { transform: rotate(var(--a)) translateY(-3px) scaleY(0.1); opacity: 0; }
      15% { opacity: 1; }
      100% { transform: rotate(var(--a)) translateY(calc(var(--r) * -1)) scaleY(1); opacity: 0; }
    }
    :host-context(.no-anim) { display: none; }
    @media (prefers-reduced-motion: reduce) { :host { display: none; } }
  `,
})
export class SparkleBurstComponent implements OnInit {
  /** Attente avant la première gerbe : deux gerbes voisines ne partent pas ensemble. */
  readonly startAfterMs = input(900);
  readonly pace = input<'calm' | 'quick'>('calm');

  protected readonly spokes = SPOKES;
  protected readonly shots = signal<Shot[]>([]);
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private count = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.timers.forEach(clearTimeout));
  }

  ngOnInit(): void {
    this.later(() => this.fire(), this.startAfterMs());
  }

  private fire(): void {
    const id = this.count++;
    const shot: Shot = { id, transform: randomTransform() };
    this.shots.update((shots) => [...shots, shot]);
    this.later(() => this.shots.update((shots) => shots.filter((s) => s.id !== id)), LIFETIME_MS);
    const [min, max] = GAP_MS[this.pace()];
    if (this.count < SHOTS[this.pace()]) this.later(() => this.fire(), randomBetween(min, max));
  }

  private later(action: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      action();
    }, ms);
    this.timers.add(timer);
  }
}

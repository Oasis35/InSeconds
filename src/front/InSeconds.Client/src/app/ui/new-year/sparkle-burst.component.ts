import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';

/** Délais entre deux gerbes : irréguliers mais fixes (pas de hasard : le rendu se teste), la série reprend en boucle. */
const GAPS_MS = [1200, 2100, 1500, 2400, 1700, 1900];
/** Une gerbe vit 1,7 s ; la série s'arrête après ce nombre de gerbes (une dizaine de secondes) : un clin d'œil, pas une boucle sans fin. */
const SHOTS = 5;
const LIFETIME_MS = 1700;
const SPOKES = Array.from({ length: 12 }, (_, i) => ({ angle: i * 30, reach: 16 + (i % 2) * 7, tone: i % 3 }));

/**
 * Une petite gerbe d'étincelles (douze traits qui partent du centre de son parent, ambre et clair), à intervalles irréguliers pendant
 * une dizaine de secondes. Que des transformations CSS ; coupée quand le téléphone demande moins de mouvement.
 */
@Component({
  selector: 'app-sparkle-burst',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'sparkle-burst', 'aria-hidden': 'true', class: 'absolute inset-0 pointer-events-none' },
  template: `
    @for (shot of shots(); track shot) {
      <span class="shot">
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
      position: absolute; left: -1px; top: 0; width: 2px; height: 7px; border-radius: 1px; opacity: 0;
      transform-origin: 50% 0; animation: spark 1.5s cubic-bezier(0.15, 0.7, 0.3, 1) 1 forwards;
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

  protected readonly spokes = SPOKES;
  protected readonly shots = signal<number[]>([]);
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
    this.shots.update((shots) => [...shots, id]);
    this.later(() => this.shots.update((shots) => shots.filter((shot) => shot !== id)), LIFETIME_MS);
    if (this.count < SHOTS) this.later(() => this.fire(), GAPS_MS[this.count % GAPS_MS.length]);
  }

  private later(action: () => void, ms: number): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      action();
    }, ms);
    this.timers.add(timer);
  }
}

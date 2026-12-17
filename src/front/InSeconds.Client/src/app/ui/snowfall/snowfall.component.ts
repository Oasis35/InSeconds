import { ChangeDetectionStrategy, Component } from '@angular/core';

const FLAKE_COUNT = 30;

/** Un flocon : tout est déduit de son rang (pas de hasard : le rendu est le même à chaque ouverture et testable). */
const FLAKES = Array.from({ length: FLAKE_COUNT }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 2 + (i % 3),
  opacity: 0.3 + (i % 4) * 0.12,
  duration: 16 + (i % 6) * 3,
  delay: -((i * 2.7) % 24),
  drift: (i % 2 === 0 ? 1 : -1) * (8 + (i % 5) * 4),
}));

/**
 * La neige du décor de Noël : des flocons lents dans le fond, sous les tuiles, sans interaction. Que des transformations CSS (aucun script par image),
 * coupées quand le téléphone demande moins de mouvement. Le parent décide de l'afficher (`isChristmasSeason`).
 */
@Component({
  selector: 'app-snowfall',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'snowfall', 'aria-hidden': 'true', class: 'fixed inset-0 overflow-hidden pointer-events-none', style: 'contain: strict' },
  template: `
    @for (flake of flakes; track $index) {
      <i
        class="flake"
        [style.left.%]="flake.left"
        [style.width.px]="flake.size"
        [style.height.px]="flake.size"
        [style.opacity]="flake.opacity"
        [style.animation-duration.s]="flake.duration"
        [style.animation-delay.s]="flake.delay"
        [style.--drift.px]="flake.drift"
      ></i>
    }
  `,
  styles: `
    :host { display: block; }
    :host-context(.no-anim) { display: none; }
    .flake { position: absolute; top: 0; border-radius: 9999px; background: rgb(var(--rgb-text)); animation: snowfall linear infinite; }
    @keyframes snowfall {
      from { transform: translate(0, -10px); }
      50% { transform: translate(var(--drift), 55vh); }
      to { transform: translate(0, 105vh); }
    }
    @media (prefers-reduced-motion: reduce) { :host { display: none; } }
  `,
})
export class SnowfallComponent {
  protected readonly flakes = FLAKES;
}

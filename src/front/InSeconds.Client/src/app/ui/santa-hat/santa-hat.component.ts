import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Le bonnet de Noël : un petit SVG décoratif, plein, sans animation ni lueur, à poser en position absolue sur l'angle d'un élément.
 * Le parent décide de l'afficher (`isChristmasSeason`) et le place. Ses couleurs sont décoratives, hors palette : le rouge n'a pas le sens « faux ».
 */
@Component({
  selector: 'app-santa-hat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'data-testid': 'santa-hat', 'aria-hidden': 'true', class: 'block pointer-events-none' },
  template: `
    <svg [attr.width]="width()" [attr.height]="width() * 0.85" viewBox="0 0 40 34" style="display:block;overflow:visible">
      <path class="hat-red" d="M4 28C3 14 11 3 27 4c-4 4-3 10 2 15l2 9z" />
      <path class="hat-shade" d="M26 4c-3 5-1 12 5 16l1 8-4 .5-2-9c-4-4-4-10 0-15.5z" />
      <rect class="hat-white" x="1" y="25.5" width="33" height="8" rx="4" />
      <circle class="hat-white" cx="29" cy="5" r="4.6" />
    </svg>
  `,
  styles: `
    .hat-red { fill: #e5334f; }
    .hat-shade { fill: #b81f3a; opacity: 0.6; }
    .hat-white { fill: #f4f6fb; }
  `,
})
export class SantaHatComponent {
  /** Largeur en pixels. */
  readonly width = input(30);
}

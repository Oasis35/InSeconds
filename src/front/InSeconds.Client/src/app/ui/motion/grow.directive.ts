import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { Growth, growWhenSeen } from './motion';

/**
 * Un dessin qui se fait quand on arrive dessus : ses éléments `data-grow` (ou lui-même) poussent, s'allument ou se tracent la première fois qu'il entre à
 * l'écran. Le contenu est là dès le départ pour les lecteurs d'écran ; rien en mouvement réduit.
 */
@Directive({ selector: '[appGrow]' })
export class GrowDirective {
  readonly appGrow = input.required<Growth>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let stop: () => void = () => undefined;
    afterNextRender(() => {
      const parts = Array.from(host.querySelectorAll<HTMLElement>('[data-grow]'));
      // Un élément masqué par son propre tracé ne compte pas comme visible : c'est alors son parent qu'on guette.
      stop = parts.length ? growWhenSeen(host, parts, this.appGrow()) : growWhenSeen(host.parentElement ?? host, [host], this.appGrow());
    });
    inject(DestroyRef).onDestroy(() => stop());
  }
}

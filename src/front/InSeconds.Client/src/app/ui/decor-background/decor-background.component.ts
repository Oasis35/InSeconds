import { Component, ChangeDetectionStrategy } from '@angular/core';

/**
 * Décor DA "IN//SECONDS" : le fond, la grille perspective et les scanlines, fixes derrière la page qui défile.
 * À poser en premier enfant d'un conteneur `.da-bg`, qui choisit le fond : dégradé violet, ou uni avec la grille effacée
 * (`.da-bg--flat`, cf. styles.scss). `ui/brand` en pose un second exemplaire, découpé à la hauteur de l'en-tête.
 */
@Component({
  selector: 'app-decor-background',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decor-background.component.html',
  host: { class: 'da-decor', 'aria-hidden': 'true' },
})
export class DecorBackgroundComponent {}

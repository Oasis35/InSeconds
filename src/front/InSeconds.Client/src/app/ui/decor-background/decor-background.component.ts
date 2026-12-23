import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { christmasNow } from '../santa-hat/christmas';
import { SnowfallComponent } from '../snowfall/snowfall.component';

/**
 * Décor DA "IN//SECONDS" : le fond, la grille perspective et les scanlines, fixes derrière la page qui défile.
 * À poser en premier enfant d'un conteneur `.da-bg`, qui choisit le fond : dégradé violet, ou uni avec la grille effacée
 * (`.da-bg--flat`, cf. styles.scss). `ui/brand` en pose un second exemplaire, découpé à la hauteur de l'en-tête.
 */
@Component({
  selector: 'app-decor-background',
  imports: [SnowfallComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decor-background.component.html',
  host: { class: 'da-decor', 'aria-hidden': 'true' },
})
export class DecorBackgroundComponent {
  /** Neige de Noël (du 1er au 25 décembre) : à demander par les écrans qui la veulent, jamais la manche ni l'admin. */
  readonly snow = input(false);
  protected readonly christmas = christmasNow();
}

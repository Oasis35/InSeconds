import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { isChristmasSeason } from '../santa-hat/christmas';
import { SnowfallComponent } from '../snowfall/snowfall.component';

/**
 * Décor DA "IN//SECONDS" : grille perspective + scanlines animées.
 * À poser en premier enfant d'un conteneur `position:relative` (ou `fixed`)
 * portant la classe `.da-bg` (fond dégradé violet, cf. styles.scss).
 */
@Component({
  selector: 'app-decor-background',
  imports: [SnowfallComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './decor-background.component.html',
})
export class DecorBackgroundComponent {
  /** Neige de Noël (du 1er au 25 décembre) : à demander par les écrans qui la veulent, jamais la manche ni l'admin. */
  readonly snow = input(false);
  protected readonly christmas = isChristmasSeason(new Date());
}

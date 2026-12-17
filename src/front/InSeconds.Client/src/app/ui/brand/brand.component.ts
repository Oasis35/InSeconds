import { NgTemplateOutlet } from '@angular/common';
import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isChristmasSeason } from './christmas';

/**
 * En-tête : le titre IN//SECONDS à gauche, posé sur la grille sans fond ni flou, et à droite ce que la page projette dans `[brandRight]`
 * (les accès du compte, ou le score en pleine manche). La barre n'est pas collante : elle défile avec la page. Sur une page qui a son propre
 * titre (`h1`), le logo devient un lien vers le jeu du jour (`homeLink`).
 */
@Component({
  selector: 'app-brand',
  imports: [RouterLink, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand.component.html',
  host: { class: 'block' },
  // Titre resserré sous 360 px de large : le titre et les trois accès du compte tiennent côte à côte sur un petit téléphone (320 px).
  styles: `
    .brand-title { font-size: 0.875rem; line-height: 1.25rem; letter-spacing: 0.1em; }
    @media (min-width: 360px) { .brand-title { font-size: 1rem; line-height: 1.5rem; letter-spacing: 0.14em; } }
    /* Bonnet de Noël (du 1er au 25 décembre) : décor posé sur l'angle du « I », sans effet ni animation. Son rouge est décoratif, il n'a pas le sens « faux ». */
    .brand-title { position: relative; }
    .santa-hat { position: absolute; left: -10px; top: -11px; transform: rotate(-17deg); transform-origin: 20% 90%; pointer-events: none; }
    .hat-red { fill: #e5334f; }
    .hat-shade { fill: #b81f3a; opacity: 0.6; }
    .hat-white { fill: #f4f6fb; }
  `,
})
export class BrandComponent {
  /** Le logo est un lien vers `/daily` au lieu du titre de la page. */
  readonly homeLink = input(false);
  /** Évalué une fois à l'ouverture de la page : le bonnet n'apparaît ni ne disparaît pendant une session. */
  protected readonly christmas = isChristmasSeason(new Date());
}

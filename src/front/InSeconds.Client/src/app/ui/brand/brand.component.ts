import { Component, ChangeDetectionStrategy, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isChristmasSeason } from '../santa-hat/christmas';
import { SantaHatComponent } from '../santa-hat/santa-hat.component';

/**
 * En-tête : le titre IN//SECONDS à gauche, posé sur la grille sans fond ni flou, et à droite ce que la page projette dans `[brandRight]`
 * (les accès du compte, ou le score en pleine manche). La barre n'est pas collante : elle défile avec la page. Sur une page qui a son propre
 * titre (`h1`), le logo devient un lien vers le jeu du jour (`homeLink`).
 */
@Component({
  selector: 'app-brand',
  imports: [RouterLink, SantaHatComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './brand.component.html',
  host: { class: 'block' },
  // Titre resserré sous 360 px de large : le titre et les trois accès du compte tiennent côte à côte sur un petit téléphone (320 px).
  styles: `
    .brand-title { font-size: 0.875rem; line-height: 1.25rem; letter-spacing: 0.1em; }
    @media (min-width: 360px) { .brand-title { font-size: 1rem; line-height: 1.5rem; letter-spacing: 0.14em; } }
    /* Bonnet de Noël (du 1er au 25 décembre) : posé sur le haut de la 2e barre du « // », incliné comme elle. */
    .brand-slash { position: relative; }
    .santa-hat { position: absolute; left: 34%; top: -14px; transform: rotate(14deg); }
  `,
})
export class BrandComponent {
  /** Le logo est un lien vers `/daily` au lieu du titre de la page. */
  readonly homeLink = input(false);
  /** Évalué une fois à l'ouverture de la page : le bonnet n'apparaît ni ne disparaît pendant une session. */
  protected readonly christmas = isChristmasSeason(new Date());
}

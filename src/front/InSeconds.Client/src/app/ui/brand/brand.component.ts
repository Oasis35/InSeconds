import { NgTemplateOutlet } from '@angular/common';
import { Component, ChangeDetectionStrategy, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { christmasNow } from '../santa-hat/christmas';
import { SantaHatComponent } from '../santa-hat/santa-hat.component';
import { newYearNow } from '../new-year/new-year';
import { NewYearBadgeComponent } from '../new-year/new-year-badge.component';
import { SparkleBurstComponent } from '../new-year/sparkle-burst.component';

/**
 * En-tête : le titre IN//SECONDS à gauche, posé sur la grille sans fond ni flou, et à droite ce que la page projette dans `[brandRight]`
 * (les accès du compte, ou le score en pleine manche). La barre n'est pas collante : elle défile avec la page. Sur une page qui a son propre
 * titre (`h1`), le logo devient un lien vers le jeu du jour (`homeLink`).
 */
@Component({
  selector: 'app-brand',
  imports: [NgTemplateOutlet, RouterLink, SantaHatComponent, NewYearBadgeComponent, SparkleBurstComponent],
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
    /* La veille du Nouvel An : les deux barres s'allument en alternance, comme un compte à rebours. */
    .blink-a { animation: slash-blink 3.2s ease-in-out infinite; }
    .blink-b { animation: slash-blink 3.2s ease-in-out infinite -1.6s; }
    @keyframes slash-blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
    :host-context(.no-anim) .blink-a, :host-context(.no-anim) .blink-b { animation: none; }
    @media (prefers-reduced-motion: reduce) { .blink-a, .blink-b { animation: none; } }
  `,
})
export class BrandComponent {
  /** Le logo est un lien vers `/daily` au lieu du titre de la page. */
  readonly homeLink = input(false);
  /** L'accueil seul anime le décor du Nouvel An (pastille qui alterne, barres qui clignotent la veille) ; ailleurs la pastille est fixe. */
  readonly lively = input(false);
  /** Les gerbes de la journée près du logo et de la pastille (l'accueil, à chaque affichage les 1er et 2 janvier). */
  readonly bursts = input(false);
  /** Évalué une fois à l'ouverture de la page : le bonnet n'apparaît ni ne disparaît pendant une session. */
  protected readonly christmas = christmasNow();
  protected readonly newYear = newYearNow();
  protected readonly blinking = computed(() => this.lively() && this.newYear?.phase === 'eve');
}

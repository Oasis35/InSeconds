import { InjectionToken } from '@angular/core';

/**
 * Ce qu'un mode déclare à la coque pour dire « il te reste un défi à jouer » : le Défi du jour aujourd'hui, un autre mode plus tard. La coque
 * (barre du bas) et les autres modes (la fin d'une série de Survie, l'accueil) lisent ces défis sans connaître le mode qui les porte : l'état
 * vit dans `ShellChromeStore` (`setChallengePending`), les textes et le lien viennent d'ici.
 */
export interface ChallengeStatusSource {
  /** Le nom stable du défi (`daily`) : la clé de son état dans la coque. */
  readonly id: string;
  /** Où mène le défi restant (`/` pour le Défi du jour). */
  readonly link: string;
  /** « Il te reste le défi du jour » : le lien discret au-dessus de l'accueil d'un autre mode. */
  readonly leftKey: string;
  /** Le titre de la carte quand le défi reste à jouer, et la phrase quand il est fait (suivie du compte à rebours). */
  readonly titleKey: string;
  readonly doneKey: string;
  /** « plus que {{ n }} h » et « plus que {{ n }} min » : le temps qui reste, avec `n`. */
  readonly leftHoursKey: string;
  readonly leftMinutesKey: string;
  /** Les secondes avant le prochain défi ; au passage à un défi neuf (la valeur remonte), un défi est de nouveau à jouer. */
  readonly secondsUntilNext: () => number;
  /**
   * Lit si le défi reste à jouer (`true`), est joué (`false`) ou inconnu (`null`) : sur une arrivée directe sur un autre mode, la page du défi
   * n'a rien dit, et la barre du bas comme la fin d'une série doivent pourtant le rappeler.
   */
  readonly load: () => Promise<boolean | null>;
}

/** Jeton multiple : un `{ provide: CHALLENGE_STATUS_SOURCES, multi: true, useValue }` par mode qui a un défi à rappeler ; aucun, aucun rappel. */
export const CHALLENGE_STATUS_SOURCES = new InjectionToken<readonly ChallengeStatusSource[]>('CHALLENGE_STATUS_SOURCES', { factory: () => [] });

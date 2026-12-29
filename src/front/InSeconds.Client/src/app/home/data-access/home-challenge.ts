import { InjectionToken, Signal, Type } from '@angular/core';

/**
 * Où en est la carte du défi de l'accueil, pour que la page décide de ce qui l'entoure :
 * - `loading` : l'état du joueur n'est pas encore lu (ou la manche s'ouvre) : ni liens d'en-tête, ni annonce, ni cartes des autres modes ;
 * - `play` : il y a encore quelque chose à jouer (défi, reprise) ou pas de défi : la carte du défi, puis les cartes des autres modes ;
 * - `done` : le défi est fait : les cartes de tête des autres modes passent devant, puis le résultat, puis les autres cartes ;
 * - `error` : l'état n'a pas pu être lu : la carte d'erreur seule.
 */
export type HomePhase = 'loading' | 'play' | 'done' | 'error';

/**
 * La carte du défi que le domaine `home` pose au centre de l'accueil (`/`) : le domaine qui la fournit (aujourd'hui `daily`) donne son composant et
 * son avancement, la page ne connaît rien de ce défi. Le composant reçoit l'entrée `leading` (une carte de tête d'un autre mode est affichée au-dessus :
 * le résultat n'est plus la tuile du moment). Fourni au niveau de la route qui monte `HomePage`, avec l'état que la carte lit.
 */
export interface HomeChallenge {
  readonly card: Type<unknown>;
  readonly phase: Signal<HomePhase>;
  /** Parties jouées par le joueur (`null` : pas encore lu), pour la cloche (l'installation après la deuxième, l'invitation aux notifications après la troisième). */
  readonly gamesPlayed: Signal<number | null>;
}

export const HOME_CHALLENGE = new InjectionToken<HomeChallenge>('HOME_CHALLENGE');

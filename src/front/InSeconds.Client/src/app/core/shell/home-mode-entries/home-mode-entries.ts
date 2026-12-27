import { InjectionToken, Type } from '@angular/core';

/**
 * L'entrée d'un domaine sur l'accueil, sous la carte du défi : un composant chargé à la demande, qui décide seul s'il
 * s'affiche. L'accueil n'importe ni les modes ni les groupes : chacun fournit la sienne (`provideSocial()` la carte amis), l'accueil affiche ce qu'il reçoit, rangé par `order`.
 */
export interface HomeModeEntry {
  /** La place sous la carte du défi, la plus petite d'abord : `HOME_ENTRY_ORDER`. */
  readonly order: number;
  readonly load: () => Promise<Type<unknown>>;
  /**
   * Une fois les défis faits, l'entrée passe au-dessus du résultat (emplacement `lead`, le reste dans `rest`) et, tant que ce signal est vrai
   * (sa carte s'affiche), c'est elle qui porte la prochaine action : la tuile du moment. L'emplacement le dit à l'accueil (`hasLeadingEntry`).
   */
  readonly leadsWhenChallengesDone?: () => boolean;
}

/** Quelles entrées un emplacement pose : toutes (défi à jouer), celles qui passent en tête, ou les autres (défi fait). */
export type HomeEntryPlacement = 'all' | 'lead' | 'rest';

/**
 * L'emplacement où une entrée est posée, lisible par l'entrée elle-même (`inject(HOME_ENTRY_PLACEMENT)`) : `lead` dit qu'elle est la tuile du moment (le défi est fait, elle passe devant le résultat).
 * Hors de l'accueil, `all`.
 */
export const HOME_ENTRY_PLACEMENT = new InjectionToken<HomeEntryPlacement>('HOME_ENTRY_PLACEMENT', { factory: () => 'all' });

/**
 * L'ordre des cartes sous celle du défi : l'invitation à proposer un morceau (contributeurs, une fois le défi fait), « Tes défis » (les défis de groupe à jouer), la carte amis, la tuile des playlists, puis les cartes des autres modes. `groupsPitch` : la carte « Créer un groupe » d'un compte sans groupe, une fois le défi fait,
 * passe après la tuile des playlists (les groupes ont leur onglet dans la barre du bas, pas les playlists) ; la carte l'applique elle-même (`style.order`) quand elle sait qu'elle est ce pitch. Le bouton du live (en test) ferme la page.
 */
export const HOME_ENTRY_ORDER = { contribute: 2, challenges: 5, friends: 10, playlists: 20, groupsPitch: 30, live: 50 } as const;

/** Jeton multiple : un `{ provide: HOME_MODE_ENTRIES, multi: true, useValue }` par domaine ; aucun, aucune entrée. */
export const HOME_MODE_ENTRIES = new InjectionToken<readonly HomeModeEntry[]>('HOME_MODE_ENTRIES', { factory: () => [] });

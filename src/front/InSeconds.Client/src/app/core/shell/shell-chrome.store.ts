import { computed } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

interface ShellChromeState {
  /** Une manche est en cours : la barre du bas disparaît pour ne pas distraire ni créer de sortie par erreur. Posé par les pages de jeu. */
  immersive: boolean;
  /** Pour chaque défi qu'un mode déclare (`ChallengeStatusSource.id`), reste-t-il à jouer ? `null` tant qu'on ne le sait pas. Posé par le mode du défi, lu par la barre (le défi qui s'agite) et les autres modes. */
  challenges: Record<string, boolean | null>;
  /** La fin de partie défile devant l'accueil (les pochettes, le total). Posé par le mode du défi ; la barre du bas s'efface (un toucher passe le défilé, il n'ouvre pas un onglet) et, quand elle s'achève, la carte du groupe y fait monter la ligne du joueur. */
  finale: boolean;
  /** Le point « Nouveau » de l'onglet Groupes (l'annonce des groupes, une fois sa carte fermée). Posé par le domaine des groupes, lu par la barre. */
  groupsNew: boolean;
  /** Un défi de groupe attend le joueur (le sien n'est pas joué) : le même point violet sur l'onglet Groupes. Posé par « Tes défis » sur l'accueil, lu par la barre. */
  groupChallengePending: boolean;
  /** Le nombre d'alertes du panneau technique de l'admin, `null` tant qu'il n'est pas lu (et pour tout compte qui n'est pas admin). Posé par le domaine admin, lu par le bouton « Admin » de l'en-tête. */
  adminAlerts: number | null;
}

/**
 * Ce que les pages se disent à travers la coque (la barre du bas) sans s'importer : le Daily et les modes y posent leur état, la
 * barre le lit. Transverse (`core/`) : aucun domaine n'y est connu.
 */
export const ShellChromeStore = signalStore(
  { providedIn: 'root' },
  withState<ShellChromeState>({ immersive: false, finale: false, challenges: {}, groupsNew: false, groupChallengePending: false, adminAlerts: null }),
  withComputed(store => {
    /** Combien de défis restent à jouer ; `null` tant qu'aucun mode n'a dit où il en est. */
    const challengesLeft = computed(() => {
      const states = Object.values(store.challenges());
      return states.every(pending => pending === null) ? null : states.filter(pending => pending === true).length;
    });
    return {
      challengesLeft,
      /** Au moins un défi reste à jouer (la barre s'agite, les autres modes le rappellent). */
      hasChallengeLeft: computed(() => (challengesLeft() ?? 0) > 0),
      /** Tous les défis connus sont joués (jamais vrai tant qu'on ne sait rien). */
      allChallengesDone: computed(() => challengesLeft() === 0),
    };
  }),
  withMethods(store => ({
    setImmersive(immersive: boolean): void {
      patchState(store, { immersive });
    },
    setFinale(finale: boolean): void {
      patchState(store, { finale });
    },
    /** Un mode dit si son défi reste à jouer (`true`), est joué (`false`) ou inconnu (`null`). */
    setChallengePending(id: string, pending: boolean | null): void {
      patchState(store, state => ({ challenges: { ...state.challenges, [id]: pending } }));
    },
    /** Où en est ce défi : `null` tant qu'il n'a rien dit. */
    challengePending(id: string): boolean | null {
      return store.challenges()[id] ?? null;
    },
    setGroupsNew(groupsNew: boolean): void {
      patchState(store, { groupsNew });
    },
    setGroupChallengePending(groupChallengePending: boolean): void {
      patchState(store, { groupChallengePending });
    },
    setAdminAlerts(adminAlerts: number | null): void {
      patchState(store, { adminAlerts });
    },
  })),
);

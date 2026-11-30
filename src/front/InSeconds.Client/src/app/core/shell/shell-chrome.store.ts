import { computed } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';

interface ShellChromeState {
  /** Le joueur a-t-il l'accès Survie ? Posé par le domaine qui le porte (`SetlistAccessStore`). Seul ce qui touche Survie en dépend : la coque (barre du bas, accueil) est pour tout le monde. */
  survie: boolean;
  /** L'accès Survie est-il répondu ? Avant, `survie` vaut « non » sans que ce soit une réponse (l'accès se lit après l'identité). */
  survieKnown: boolean;
  /** Une manche est en cours : la barre du bas disparaît pour ne pas distraire ni créer de sortie par erreur. Posé par les pages de jeu. */
  immersive: boolean;
  /** Pour chaque défi qu'un mode déclare (`ChallengeStatusSource.id`), reste-t-il à jouer ? `null` tant qu'on ne le sait pas. Posé par le mode du défi, lu par la barre (le défi qui s'agite) et les autres modes. */
  challenges: Record<string, boolean | null>;
  /** Le point « Nouveau » de l'onglet Groupes (l'annonce des groupes, une fois sa carte fermée). Posé par le domaine des groupes, lu par la barre. */
  groupsNew: boolean;
  /** Le nombre d'alertes du panneau technique de l'admin, `null` tant qu'il n'est pas lu (et pour tout compte qui n'est pas admin). Posé par le domaine admin, lu par le bouton « Admin » de l'en-tête. */
  adminAlerts: number | null;
}

/**
 * Ce que les pages se disent à travers la coque (la barre du bas) sans s'importer : le Daily et les modes y posent leur état, la
 * barre le lit. Transverse (`core/`) : aucun domaine n'y est connu.
 */
export const ShellChromeStore = signalStore(
  { providedIn: 'root' },
  withState<ShellChromeState>({ survie: false, survieKnown: false, immersive: false, challenges: {}, groupsNew: false, adminAlerts: null }),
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
    /** `known` : faux tant que l'accès n'est pas lu (les tests qui posent seulement `survie` le sont d'office). */
    setSurvie(survie: boolean, known = true): void {
      patchState(store, { survie, survieKnown: known });
    },
    setImmersive(immersive: boolean): void {
      patchState(store, { immersive });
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
    setAdminAlerts(adminAlerts: number | null): void {
      patchState(store, { adminAlerts });
    },
  })),
);

import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { PermissionDefinition, PlayerGame, RegisteredPlayer, StreakBucketKey, filterPlayers, inStreakBucket, streakBuckets } from '../domain/registered-player';
import { AdminCounts } from './admin-counts';
import { AdminPlayersApi } from './players.api';

export type HistoryStatus = 'idle' | 'loading' | 'error';

/** L'identifiant d'un interrupteur de droit dans `permissionPending`. */
export function permissionId(playerId: string, key: string): string {
  return `${playerId}|${key}`;
}

interface PlayersState {
  players: readonly RegisteredPlayer[];
  /** Part des joueurs d'un jour revenus le lendemain (30 jours), `null` sans joueur sur la période. */
  nextDayReturnRate: number | null;
  filter: string;
  /** La tranche de séries posée par un compteur de l'onglet, `null` : tous les comptes. */
  streakFilter: StreakBucketKey | null;
  /** Ligne dépliée (une seule à la fois). */
  expandedId: string | null;
  /** Dernier historique lu par joueur : reste affiché pendant un rechargement et si celui-ci échoue. */
  histories: Readonly<Record<string, readonly PlayerGame[]>>;
  /** État de la lecture de l'historique du joueur déplié. */
  historyStatus: HistoryStatus;
  /** Les droits que l'écran montre (déclarés par les modules). */
  definitions: readonly PermissionDefinition[];
  /** Les interrupteurs de droits qui attendent la réponse de l'API, par `permissionId(playerId, key)`. */
  permissionPending: readonly string[];
  /** Le dernier changement de droit refusé par l'API (l'interrupteur revient à son état d'avant). */
  permissionError: AppError | null;
  /** Les comptes dont la remise à zéro du pseudo attend la réponse de l'API. */
  pseudoResetPending: readonly string[];
  /** La dernière remise à zéro de pseudo refusée par l'API (le pseudo affiché n'a pas changé). */
  pseudoResetError: AppError | null;
}

/**
 * L'onglet Joueurs : comptes inscrits (lus à l'ouverture avec leurs droits et la liste des droits connus, deux lectures pour tous les
 * interrupteurs), filtre texte, ligne dépliée et son historique, relu à chaque dépliage (une partie a pu être jouée entre-temps).
 */
export const AdminPlayersStore = signalStore(
  withRequestStatus(),
  withState<PlayersState>({
    players: [], nextDayReturnRate: null, filter: '', streakFilter: null, expandedId: null, histories: {}, historyStatus: 'idle', definitions: [], permissionPending: [], permissionError: null, pseudoResetPending: [], pseudoResetError: null,
  }),
  withComputed(({ players, filter, streakFilter, expandedId, histories, historyStatus }) => ({
    filteredPlayers: computed(() => {
      const bucket = streakFilter();
      const byText = filterPlayers(players(), filter());
      return bucket === null ? byText : byText.filter(p => inStreakBucket(p, bucket));
    }),
    /** Les séries en cours des comptes, par longueur. */
    streaks: computed(() => streakBuckets(players())),
    /** Historique à montrer pour la ligne dépliée : les parties connues (ou `null`) et l'état de la lecture. */
    expandedHistory: computed(() => {
      const id = expandedId();
      return id === null ? null : { games: histories()[id] ?? null, status: historyStatus() };
    }),
  })),
  withMethods((store, api = inject(AdminPlayersApi), counts = inject(AdminCounts)) => {
    let latestLoad = 0;
    let latestHistory = 0;

    return {
      async load(): Promise<void> {
        const mine = ++latestLoad;
        patchState(store, setPending());
        try {
          const [page, definitions] = await Promise.all([api.list(), api.listPermissionDefinitions()]);
          if (mine !== latestLoad) return;
          counts.setPlayers(page.players.length);
          patchState(store, { players: page.players, nextDayReturnRate: page.nextDayReturnRate, definitions, permissionError: null }, setFulfilled());
        } catch (error) {
          const appError = await toAppError(error);
          if (mine === latestLoad) patchState(store, setError(appError));
        }
      },

      setFilter: (filter: string) => patchState(store, { filter }),
      /** Pose la tranche de séries d'un compteur ; la même tranche une seconde fois la retire (tous les comptes). */
      toggleStreakFilter: (key: StreakBucketKey) => patchState(store, { streakFilter: store.streakFilter() === key ? null : key }),
      clearStreakFilter: () => patchState(store, { streakFilter: null }),

      /**
       * Donne (ou retire) un droit à un compte. L'état affiché ne change qu'une fois l'API d'accord ; un refus se lit dans `permissionError`.
       * Rend `true` si c'est fait.
       */
      async setPermission(playerId: string, key: string, enabled: boolean): Promise<boolean> {
        const id = permissionId(playerId, key);
        if (store.permissionPending().includes(id)) return false;
        patchState(store, { permissionPending: [...store.permissionPending(), id], permissionError: null });
        try {
          await api.setPermission(playerId, key, enabled);
          patchState(store, {
            players: store.players().map(p => {
              if (p.id !== playerId) return p;
              const others = p.permissions.filter(k => k !== key);
              return { ...p, permissions: enabled ? [...others, key].sort((a, b) => a.localeCompare(b)) : others };
            }),
          });
          return true;
        } catch (error) {
          patchState(store, { permissionError: await toAppError(error) });
          return false;
        } finally {
          patchState(store, { permissionPending: store.permissionPending().filter(p => p !== id) });
        }
      },

      /**
       * Remet le pseudo d'un compte à zéro (modération) : l'API attribue un pseudo neutre, que la liste montre aussitôt. Rend `true` si c'est fait ;
       * un refus se lit dans `pseudoResetError` et ne change rien.
       */
      async resetPseudo(playerId: string): Promise<boolean> {
        if (store.pseudoResetPending().includes(playerId)) return false;
        patchState(store, { pseudoResetPending: [...store.pseudoResetPending(), playerId], pseudoResetError: null });
        try {
          const pseudo = await api.resetPseudo(playerId);
          patchState(store, { players: store.players().map(p => (p.id === playerId ? { ...p, pseudo } : p)) });
          return true;
        } catch (error) {
          patchState(store, { pseudoResetError: await toAppError(error) });
          return false;
        } finally {
          patchState(store, { pseudoResetPending: store.pseudoResetPending().filter(id => id !== playerId) });
        }
      },

      /** Déplie la ligne (et relit son historique), ou la replie si elle l'était. */
      async toggle(playerId: string): Promise<void> {
        if (store.expandedId() === playerId) {
          latestHistory++;
          patchState(store, { expandedId: null, historyStatus: 'idle' });
          return;
        }
        const mine = ++latestHistory;
        patchState(store, { expandedId: playerId, historyStatus: 'loading' });
        try {
          const games = await api.history(playerId);
          if (mine !== latestHistory) return;
          patchState(store, { histories: { ...store.histories(), [playerId]: games }, historyStatus: 'idle' });
        } catch {
          if (mine === latestHistory) patchState(store, { historyStatus: 'error' });
        }
      },
    };
  }),
);

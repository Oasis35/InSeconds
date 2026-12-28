import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { Contributor } from '../domain/contributions';
import {
  CONTRIBUTE_PERMISSION, PermissionDefinition, PlayerCountFilter, PlayerGame, PlayerSort, RegisteredPlayer, TESTER_PERMISSION, filterPlayers, hasPermission,
  matchesCountFilter, sortPlayers, streakBuckets, NotificationTestResult,
} from '../domain/registered-player';
import { CatalogueApi } from './catalogue.api';
import { AdminNotificationsApi } from './notifications.api';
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
  /** Le filtre posé par un compteur de l'onglet (récents, testeurs, une tranche de séries), `null` : tous les comptes. */
  countFilter: PlayerCountFilter | null;
  /** L'ordre de la liste. */
  sort: PlayerSort;
  /** Le compte dont la page est ouverte (un seul à la fois). */
  selectedId: string | null;
  /** Dernier historique lu par joueur : reste affiché pendant un rechargement et si celui-ci échoue. */
  histories: Readonly<Record<string, readonly PlayerGame[]>>;
  /** État de la lecture de l'historique du compte ouvert. */
  historyStatus: HistoryStatus;
  /** Dernière fiche de contributeur lue par compte : reste affichée pendant un rechargement et si celui-ci échoue. */
  contributions: Readonly<Record<string, Contributor>>;
  /** État de la lecture de la fiche de contributeur du compte ouvert. */
  contributionStatus: HistoryStatus;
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
  /** Le dernier envoi d'essai ou la dernière réinitialisation des notifications, pour un compte. */
  notificationAction: { readonly playerId: string; readonly pending: boolean; readonly results: readonly NotificationTestResult[] | null; readonly error: AppError | null } | null;
}

/**
 * L'onglet Joueurs et la page d'un joueur : comptes inscrits (lus à l'ouverture avec leurs droits et la liste des droits connus, deux lectures pour tous les
 * interrupteurs), filtre texte, filtre d'un compteur, tri, compte ouvert sur sa page et son historique, relu à chaque
 * ouverture (une partie a pu être jouée entre-temps). Aucune mutation locale : après un droit donné ou un pseudo remis à zéro, la liste est relue.
 */
export const AdminPlayersStore = signalStore(
  withRequestStatus(),
  withState<PlayersState>({
    players: [], nextDayReturnRate: null, filter: '', countFilter: null, sort: 'lastSeen', selectedId: null, histories: {}, historyStatus: 'idle', contributions: {}, contributionStatus: 'idle', definitions: [], permissionPending: [], permissionError: null, pseudoResetPending: [], pseudoResetError: null, notificationAction: null,
  }),
  withComputed(({ players, filter, countFilter, sort, selectedId, histories, historyStatus, contributions, contributionStatus }) => ({
    filteredPlayers: computed(() => {
      const kept = countFilter();
      const now = Date.now();
      const byText = filterPlayers(players(), filter());
      return sortPlayers(kept === null ? byText : byText.filter(p => matchesCountFilter(p, kept, now)), sort());
    }),
    /** Les compteurs « récents » et « testeurs », sur tous les comptes (jamais sur la liste déjà filtrée). */
    recentCount: computed(() => {
      const now = Date.now();
      return players().filter(p => matchesCountFilter(p, 'recent', now)).length;
    }),
    testerCount: computed(() => players().filter(p => hasPermission(p, TESTER_PERMISSION)).length),
    contributorCount: computed(() => players().filter(p => hasPermission(p, CONTRIBUTE_PERMISSION)).length),
    notifiedCount: computed(() => players().filter(p => !!p.notifications).length),
    /** Les séries en cours des comptes, par longueur. */
    streaks: computed(() => streakBuckets(players())),
    /** Un filtre ou un texte est posé : la liste montrée n'est pas la liste entière. */
    isNarrowed: computed(() => countFilter() !== null || filter().trim().length > 0),
    /** La fiche de contributeur à montrer pour le compte ouvert : la dernière lue (ou `null`) et l'état de la lecture. */
    selectedContribution: computed(() => {
      const id = selectedId();
      return id === null ? null : { contributor: contributions()[id] ?? null, status: contributionStatus() };
    }),
    /** Historique à montrer pour le compte ouvert : les parties connues (ou `null`) et l'état de la lecture. */
    selectedHistory: computed(() => {
      const id = selectedId();
      return id === null ? null : { games: histories()[id] ?? null, status: historyStatus() };
    }),
  })),
  withMethods((store, api = inject(AdminPlayersApi), catalogue = inject(CatalogueApi), notifications = inject(AdminNotificationsApi)) => {
    let latestLoad = 0;
    let latestHistory = 0;
    let latestContribution = 0;

    async function load(): Promise<void> {
      const mine = ++latestLoad;
      patchState(store, setPending());
      try {
        const [page, definitions] = await Promise.all([api.list(), api.listPermissionDefinitions()]);
        if (mine !== latestLoad) return;
        patchState(store, { players: page.players, nextDayReturnRate: page.nextDayReturnRate, definitions, permissionError: null }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latestLoad) patchState(store, setError(appError));
      }
    }

    /** Relit les comptes sans repasser par l'état de chargement : la liste et la page ouverte restent à l'écran. Un échec se lit dans `error`. */
    async function refresh(): Promise<void> {
      const mine = ++latestLoad;
      try {
        const known = store.definitions();
        const [page, definitions] = await Promise.all([api.list(), known.length > 0 ? known : api.listPermissionDefinitions()]);
        if (mine !== latestLoad) return;
        // Elle a pu dépasser un `load` en cours : c'est elle qui finit le chargement.
        patchState(store, { players: page.players, nextDayReturnRate: page.nextDayReturnRate, definitions }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latestLoad) patchState(store, setError(appError));
      }
    }

    /** Une action à la fois sur les notifications d'un compte ; son issue ou son refus s'affiche sur sa page. */
    async function onNotifications(playerId: string, action: () => Promise<readonly NotificationTestResult[] | null>): Promise<void> {
      if (store.notificationAction()?.pending) return;
      patchState(store, { notificationAction: { playerId, pending: true, results: null, error: null } });
      try {
        const results = await action();
        patchState(store, { notificationAction: { playerId, pending: false, results, error: null } });
      } catch (error) {
        patchState(store, { notificationAction: { playerId, pending: false, results: null, error: await toAppError(error) } });
      }
    }

    return {
      testNotification: (playerId: string): Promise<void> =>
        onNotifications(playerId, async () => {
          const results = await notifications.sendTest(playerId);
          // Un abonnement mort vient d'être supprimé : la liste le dit.
          if (results.some(r => r.outcome === 'gone')) await refresh();
          return results;
        }),
      resetNotifications: (playerId: string): Promise<void> =>
        onNotifications(playerId, async () => {
          await notifications.reset(playerId);
          await refresh();
          return null;
        }),

      /** À l'ouverture d'une page : la première lecture, puis des relectures qui laissent la liste à l'écran. */
      open: (): Promise<void> => (store.isFulfilled() ? refresh() : load()),
      load,

      setFilter: (filter: string) => patchState(store, { filter }),
      /** Pose le filtre d'un compteur ; le même une seconde fois le retire (tous les comptes). */
      toggleCountFilter: (key: PlayerCountFilter) => patchState(store, { countFilter: store.countFilter() === key ? null : key }),
      /** Retire le filtre d'un compteur (le compteur « Tous »). */
      clearCountFilter: () => patchState(store, { countFilter: null }),
      /** Retire le texte et le filtre d'un compteur : la liste entière. */
      clearFilters: () => patchState(store, { filter: '', countFilter: null }),
      /** Les derniers inscrits d'abord, ou de nouveau les plus récemment vus (l'ordre de l'API). */
      toggleCreatedSort: () => patchState(store, { sort: store.sort() === 'created' ? 'lastSeen' : 'created' }),

      /**
       * Donne (ou retire) un droit à un compte, puis relit la liste : l'état affiché est celui du serveur, jamais une supposition. Un refus se lit
       * dans `permissionError` (l'interrupteur reste à son état). Rend `true` si c'est fait.
       */
      async setPermission(playerId: string, key: string, enabled: boolean): Promise<boolean> {
        const id = permissionId(playerId, key);
        if (store.permissionPending().includes(id)) return false;
        patchState(store, { permissionPending: [...store.permissionPending(), id], permissionError: null });
        try {
          await api.setPermission(playerId, key, enabled);
          await refresh();
          return true;
        } catch (error) {
          patchState(store, { permissionError: await toAppError(error) });
          return false;
        } finally {
          patchState(store, { permissionPending: store.permissionPending().filter(p => p !== id) });
        }
      },

      /**
       * Remet le pseudo d'un compte à zéro (modération) : l'API attribue un pseudo neutre, que la liste relue montre ensuite. Rend `true` si c'est
       * fait ; un refus se lit dans `pseudoResetError` et ne change rien.
       */
      async resetPseudo(playerId: string): Promise<boolean> {
        if (store.pseudoResetPending().includes(playerId)) return false;
        patchState(store, { pseudoResetPending: [...store.pseudoResetPending(), playerId], pseudoResetError: null });
        try {
          await api.resetPseudo(playerId);
          await refresh();
          return true;
        } catch (error) {
          patchState(store, { pseudoResetError: await toAppError(error) });
          return false;
        } finally {
          patchState(store, { pseudoResetPending: store.pseudoResetPending().filter(id => id !== playerId) });
        }
      },

      /** Lit la fiche de contributeur d'un compte (ses propositions) ; la page l'appelle quand le compte ouvert a le droit de proposer. */
      async loadContributions(playerId: string): Promise<void> {
        const mine = ++latestContribution;
        patchState(store, { contributionStatus: 'loading' });
        try {
          const contributor = await catalogue.getContributor(playerId);
          if (mine !== latestContribution) return;
          patchState(store, { contributions: { ...store.contributions(), [playerId]: contributor }, contributionStatus: 'idle' });
        } catch {
          if (mine === latestContribution) patchState(store, { contributionStatus: 'error' });
        }
      },

      /** Ouvre un compte (et relit son historique), ou le ferme avec `null`. */
      async show(playerId: string | null): Promise<void> {
        if (playerId === store.selectedId()) return;
        const mine = ++latestHistory;
        // L'issue d'un essai de notification ne se remontre pas à la visite suivante.
        if (!store.notificationAction()?.pending) patchState(store, { notificationAction: null });
        if (playerId === null) {
          patchState(store, { selectedId: null, historyStatus: 'idle', permissionError: null, pseudoResetError: null });
          return;
        }
        patchState(store, { selectedId: playerId, historyStatus: 'loading', permissionError: null, pseudoResetError: null });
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

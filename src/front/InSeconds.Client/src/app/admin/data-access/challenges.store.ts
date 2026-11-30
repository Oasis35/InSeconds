import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { ClipboardService } from '../../core/clipboard/clipboard.service';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { ChallengeStats, RecomputeAllResult, completeMonths, inMonth, mergeChallenges, resolveMonth } from '../domain/challenge';
import { ChallengesApi } from './challenges.api';

const COPIED_VISIBLE_MS = 1500;

interface ChallengesState {
  /** Les défis lus jusqu'ici : les plus récents, puis chaque mois ouvert, du plus récent au plus ancien. */
  stats: readonly ChallengeStats[];
  /** Tous les mois qui ont un défi (`aaaa-mm`), du plus récent au plus ancien : les bornes de ‹ ›. */
  months: readonly string[];
  /** Les mois dont tous les défis sont lus. */
  loadedMonths: readonly string[];
  /** Le mois en cours de lecture, ou `null`. */
  loadingMonth: string | null;
  /** Le mois choisi avec ‹ › (ou repris de l'adresse), ou `null` : le mois affiché est alors celui que `resolveMonth` retient. */
  requestedMonth: string | null;
  highlightedPlayerId: string | null;
  /** Le joueur dont l'identifiant vient d'être copié (« Copié ! » pendant un instant). */
  copiedPlayerId: string | null;
  /** Les jours dont le recalcul est en cours. */
  recomputingDays: readonly string[];
  /** L'erreur du dernier recalcul de chaque jour (retirée au recalcul suivant). */
  recomputeErrors: Readonly<Record<string, AppError>>;
  /** Le recalcul de tous les jours figés est en cours. */
  recomputingAll: boolean;
  /** Le compte rendu du dernier « tout recalculer » (jours refaits, jours en échec), ou `null`. */
  recomputeAllResult: RecomputeAllResult | null;
  /** L'erreur du dernier « tout recalculer », ou `null`. */
  recomputeAllError: AppError | null;
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

/**
 * Les stats des défis : les 30 derniers à l'ouverture, puis chaque mois plus ancien quand on y navigue, rangées par mois ; les défis dépliés, le joueur mis en surbrillance, et le recalcul des stats d'un
 * jour fini. Servent l'onglet Défis et, sur l'accueil, les joueurs et les morceaux du jour affiché. Lues à l'ouverture de la page.
 */
export const ChallengesStore = signalStore(
  withRequestStatus(),
  withState<ChallengesState>({
    stats: [], months: [], loadedMonths: [], loadingMonth: null, requestedMonth: null, highlightedPlayerId: null, copiedPlayerId: null,
    recomputingDays: [], recomputeErrors: {}, recomputingAll: false, recomputeAllResult: null, recomputeAllError: null,
  }),
  withComputed(({ stats, months, requestedMonth }) => {
    const month = computed(() => resolveMonth(requestedMonth(), months(), currentMonth()));
    return {
      month,
      statsForMonth: computed(() => inMonth(stats(), month())),
    };
  }),
  withMethods((store, api = inject(ChallengesApi), clipboard = inject(ClipboardService)) => {
    let latestLoad = 0;
    let copiedTimer: ReturnType<typeof setTimeout> | null = null;

    /** Lit les défis du mois affiché s'ils ne sont pas tous là (une seule lecture à la fois par mois). Rien avant la première lecture. */
    const loadMonth = async (): Promise<void> => {
      const month = store.month();
      if (!store.isFulfilled() || store.loadedMonths().includes(month) || !store.months().includes(month)) return;
      if (store.loadingMonth() === month) return;
      const mine = latestLoad;
      patchState(store, { loadingMonth: month });
      try {
        const page = await api.loadStats(month);
        if (mine !== latestLoad) return;
        patchState(store, {
          stats: mergeChallenges(store.stats(), page.challenges), months: page.months, loadedMonths: [...store.loadedMonths(), month],
        });
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latestLoad) patchState(store, setError(appError));
      } finally {
        if (store.loadingMonth() === month) patchState(store, { loadingMonth: null });
      }
    };

    const withoutError = (day: string) =>
      Object.fromEntries(Object.entries(store.recomputeErrors()).filter(([key]) => key !== day));

    return {
      /** Lit les stats des derniers défis, puis le mois demandé s'il n'y est pas en entier ; une réponse plus ancienne, arrivée après une plus récente, n'écrit rien. */
      async load(): Promise<void> {
        const mine = ++latestLoad;
        patchState(store, setPending());
        try {
          const page = await api.loadStats();
          if (mine !== latestLoad) return;
          patchState(store, {
            stats: page.challenges, months: page.months, loadedMonths: completeMonths(page), loadingMonth: null,
          }, setFulfilled());
        } catch (error) {
          const appError = await toAppError(error);
          if (mine === latestLoad) patchState(store, setError(appError));
          return;
        }
        await loadMonth();
      },

      /** Demande un mois (`aaaa-mm`, celui de l'adresse `?mois=`) ; un mois sans défi laisse `resolveMonth` en choisir un autre. */
      async requestMonth(month: string | null): Promise<void> {
        patchState(store, { requestedMonth: month });
        await loadMonth();
      },

      /** Surligne le joueur sur tous les défis ; un second clic (ou un autre joueur) bascule. */
      toggleHighlight(playerId: string): void {
        patchState(store, { highlightedPlayerId: store.highlightedPlayerId() === playerId ? null : playerId });
      },

      /** Copie l'identifiant complet et affiche « Copié ! » un instant ; rien si la copie échoue. */
      async copyPlayerId(playerId: string): Promise<void> {
        if (!(await clipboard.copy(playerId))) return;
        if (copiedTimer !== null) clearTimeout(copiedTimer);
        patchState(store, { copiedPlayerId: playerId });
        copiedTimer = setTimeout(() => {
          copiedTimer = null;
          if (store.copiedPlayerId() === playerId) patchState(store, { copiedPlayerId: null });
        }, COPIED_VISIBLE_MS);
      },

      /** Recalcule les stats d'un jour fini : le défi de la liste est remplacé par la réponse. */
      async recompute(day: string): Promise<void> {
        if (store.recomputingDays().includes(day)) return;
        patchState(store, { recomputingDays: [...store.recomputingDays(), day], recomputeErrors: withoutError(day) });
        try {
          const recomputed = await api.recompute(day);
          patchState(store, { stats: store.stats().map(c => (c.id === recomputed.id ? recomputed : c)) });
        } catch (error) {
          const appError = await toAppError(error);
          patchState(store, { recomputeErrors: { ...store.recomputeErrors(), [day]: appError } });
        } finally {
          patchState(store, { recomputingDays: store.recomputingDays().filter(d => d !== day) });
        }
      },

      /**
       * Refait la photo figée de tous les jours terminés (une seule fois à la fois) et garde le compte rendu. Les chiffres ne changent
       * pas ici : la page relit les défis, puis l'accueil, quand il n'y a pas d'erreur.
       */
      async recomputeAll(): Promise<void> {
        if (store.recomputingAll()) return;
        patchState(store, { recomputingAll: true, recomputeAllResult: null, recomputeAllError: null });
        try {
          patchState(store, { recomputeAllResult: await api.recomputeAll() });
        } catch (error) {
          patchState(store, { recomputeAllError: await toAppError(error) });
        } finally {
          patchState(store, { recomputingAll: false });
        }
      },
    };
  }),
);

import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { DEFAULT_STATS_PERIOD, Stats } from '../domain/stats';
import { StatsApi } from './stats.api';

interface StatsState {
  stats: Stats | null;
  /** La période demandée, en jours. */
  period: number;
  /** Le mode demandé, sous le nom que lui donne l'API ; `null` : tous. */
  mode: string | null;
}

/**
 * La page Audience (qui fournit son instance) : une période (7, 30 ou 90 jours), un mode ou tous, et les chiffres qui vont avec ; l'ancien
 * affichage reste pendant la relecture, et part avec un échec : ce serait celui d'un autre choix.
 */
export const StatsStore = signalStore(
  withRequestStatus(),
  withState<StatsState>({ stats: null, period: DEFAULT_STATS_PERIOD, mode: null }),
  withMethods((store, api = inject(StatsApi)) => {
    /** Une réponse plus ancienne, arrivée après la plus récente, n'écrit rien. */
    let latest = 0;

    async function load(period: number, mode: string | null): Promise<void> {
      const mine = ++latest;
      patchState(store, { period, mode }, setPending());
      try {
        const stats = await api.getStats(period, mode);
        if (mine === latest) patchState(store, { stats }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latest) patchState(store, { stats: null }, setError(appError));
      }
    }

    return {
      /** Lit, ou relit, la période et le mode choisis. */
      reload: (): Promise<void> => load(store.period(), store.mode()),
      async selectPeriod(period: number): Promise<void> {
        if (period !== store.period()) await load(period, store.mode());
      },
      async selectMode(mode: string | null): Promise<void> {
        if (mode !== store.mode()) await load(store.period(), mode);
      },
    };
  }),
);

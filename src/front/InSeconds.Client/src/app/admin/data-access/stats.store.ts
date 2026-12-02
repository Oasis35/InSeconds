import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { PlayerBreakdown } from '../domain/dashboard';
import { DEFAULT_STATS_PERIOD, Stats } from '../domain/stats';
import { StatsApi } from './stats.api';

interface StatsState {
  stats: Stats | null;
  /** La période demandée, en jours. */
  period: number;
  /** Les joueurs connus et vus (Audience seulement) ; `null` tant qu'ils ne sont pas lus, ou si leur lecture échoue : le bloc se masque. */
  players: PlayerBreakdown | null;
}

/**
 * Les pages Audience et Jeu (chacune fournit son instance) : une période (7, 30 ou 90 jours) et les chiffres qui vont avec ; l'ancien
 * affichage reste pendant la relecture.
 */
export const StatsStore = signalStore(
  withRequestStatus(),
  withState<StatsState>({ stats: null, period: DEFAULT_STATS_PERIOD, players: null }),
  withMethods((store, api = inject(StatsApi)) => {
    /** Une réponse plus ancienne, arrivée après la plus récente, n'écrit rien. */
    let latest = 0;

    async function load(period: number): Promise<void> {
      const mine = ++latest;
      patchState(store, { period }, setPending());
      try {
        const stats = await api.getStats(period);
        if (mine === latest) patchState(store, { stats }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latest) patchState(store, setError(appError));
      }
    }

    return {
      load,
      /** Lit les joueurs connus et vus (page Audience). Un échec n'est pas une erreur de page : le bloc reste masqué. */
      async loadPlayers(): Promise<void> {
        try {
          patchState(store, { players: await api.getPlayers() });
        } catch {
          patchState(store, { players: null });
        }
      },
      async selectPeriod(period: number): Promise<void> {
        if (period !== store.period()) await load(period);
      },
    };
  }),
);

import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { RepairAction, TodayRepair } from '../domain/today-repair';
import { TodayRepairApi } from './today-repair.api';

interface TodayRepairState {
  /** L'état du défi du jour ; `null` tant que ce n'est pas lu, ou si la lecture a échoué (le menu n'offre alors aucune réparation). */
  repair: TodayRepair | null;
  /** L'action en cours (une seule à la fois), ou `null`. */
  busy: RepairAction | null;
  /** L'échec de la dernière action (retiré à la suivante), ou `null`. */
  error: AppError | null;
}

/**
 * La réparation du défi du jour (menu « ⋯ » de l'écran Jour) : générer le défi s'il manque, changer un morceau, tout refaire. Le store ne garde
 * que l'état du moment, aucune trace des actions. Après chaque action il **relit** l'état (jamais de mutation locale) ; la page relit ensuite
 * l'accueil et les défis.
 */
export const TodayRepairStore = signalStore(
  withState<TodayRepairState>({ repair: null, busy: null, error: null }),
  withMethods((store, api = inject(TodayRepairApi)) => {
    let latestLoad = 0;

    const load = async (): Promise<void> => {
      const mine = ++latestLoad;
      try {
        const repair = await api.load();
        if (mine === latestLoad) patchState(store, { repair });
      } catch {
        if (mine === latestLoad) patchState(store, { repair: null });
      }
    };

    return {
      load,

      /**
       * Lance l'action puis relit l'état, réussie ou non (un refus 409 dit que l'état a changé). Rend `true` si elle a réussi ; l'échec est dans
       * `error`. Sans effet si une autre action tourne.
       */
      async run(action: RepairAction, position?: number): Promise<boolean> {
        if (store.busy() !== null) return false;
        patchState(store, { busy: action, error: null });
        let done = false;
        try {
          if (action === 'generate') await api.generate();
          else if (action === 'regenerate') await api.regenerate();
          else await api.replaceTrack(position ?? 0);
          done = true;
        } catch (error) {
          patchState(store, { error: await toAppError(error) });
        }
        await load();
        patchState(store, { busy: null });
        return done;
      },

      clearError(): void {
        patchState(store, { error: null });
      },
    };
  }),
);

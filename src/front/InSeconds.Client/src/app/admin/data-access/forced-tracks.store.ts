import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { ForcedTracks } from '../domain/forced-tracks';
import { ForcedTracksApi } from './forced-tracks.api';

interface ForcedTracksState {
  /** Les morceaux imposés pour demain ; `null` tant que ce n'est pas lu, ou si la lecture a échoué (l'onglet n'offre alors pas « Imposer »). */
  forced: ForcedTracks | null;
  saving: boolean;
  /** L'échec du dernier enregistrement (retiré au suivant), ou `null`. */
  error: AppError | null;
}

/**
 * Les morceaux imposés au défi de demain (onglet Morceaux). Le store ne garde que l'état du moment : après chaque enregistrement il **relit**
 * (jamais de mutation locale), réussi ou non (un refus 409 dit que l'état a changé).
 */
export const ForcedTracksStore = signalStore(
  withState<ForcedTracksState>({ forced: null, saving: false, error: null }),
  withMethods((store, api = inject(ForcedTracksApi)) => {
    let latestLoad = 0;

    const load = async (): Promise<void> => {
      const mine = ++latestLoad;
      try {
        const forced = await api.get();
        if (mine === latestLoad) patchState(store, { forced });
      } catch {
        if (mine === latestLoad) patchState(store, { forced: null });
      }
    };

    const save = async (trackIds: readonly number[]): Promise<boolean> => {
      if (store.saving()) return false;
      patchState(store, { saving: true, error: null });
      let done = false;
      try {
        await api.set(trackIds);
        done = true;
      } catch (error) {
        patchState(store, { error: await toAppError(error) });
      }
      await load();
      patchState(store, { saving: false });
      return done;
    };

    return {
      load,
      /** Impose ces morceaux **en plus** de ceux d'avant. */
      add: (trackIds: readonly number[]) => save([...new Set([...(store.forced()?.trackIds ?? []), ...trackIds])]),
      remove: (trackId: number) => save((store.forced()?.trackIds ?? []).filter(id => id !== trackId)),
      clear: () => save([]),
      clearError: () => patchState(store, { error: null }),
    };
  }),
);

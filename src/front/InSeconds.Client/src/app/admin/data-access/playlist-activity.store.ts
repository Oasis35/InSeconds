import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { ModeActivity } from '../domain/mode-activity';
import { AdminPlaylistsApi } from './playlists.api';

/** La fréquentation des défis sur playlist, jour par jour (la page Playlists fournit son instance). Son échec ne cache pas la liste des playlists. */
export const PlaylistActivityStore = signalStore(
  withRequestStatus(),
  withState<{ activity: ModeActivity | null }>({ activity: null }),
  withMethods((store, api = inject(AdminPlaylistsApi)) => ({
    async load(): Promise<void> {
      patchState(store, setPending());
      try {
        patchState(store, { activity: await api.activity() }, setFulfilled());
      } catch (error) {
        patchState(store, setError(await toAppError(error)));
      }
    },
  })),
);

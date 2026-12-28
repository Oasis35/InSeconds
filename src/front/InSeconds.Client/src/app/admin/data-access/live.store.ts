import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { AdminLive } from '../domain/admin-live';
import { AdminLiveApi } from './live.api';

/** L'écran Live de l'admin (la page fournit son instance). */
export const AdminLiveStore = signalStore(
  withRequestStatus(),
  withState<{ live: AdminLive | null }>({ live: null }),
  withMethods((store, api = inject(AdminLiveApi)) => {
    let reading = false;
    return {
      async load(): Promise<void> {
        patchState(store, setPending());
        try {
          patchState(store, { live: await api.read() }, setFulfilled());
        } catch (error) {
          patchState(store, setError(await toAppError(error)));
        }
      },
      /** Relit sans rien changer à l'écran en attendant : une lecture à la fois, un échec laisse les derniers chiffres. Rien tant que la première lecture n'a pas abouti. */
      async poll(): Promise<void> {
        if (reading || store.live() === null) return;
        reading = true;
        try {
          patchState(store, { live: await api.read() });
        } catch {
          // La prochaine relecture réessaie.
        } finally {
          reading = false;
        }
      },
    };
  }),
);

import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { CheckedPlaylist, Sources, sourcesNeedAttention } from '../domain/sources';
import { AdminCounts } from './admin-counts';
import { CatalogueApi } from './catalogue.api';

interface SourcesState {
  sources: Sources | null;
  /** Ce que Deezer a répondu pour la playlist collée (« Vérifier ») ; `null` : rien de vérifié. */
  checked: CheckedPlaylist | null;
  /** Une action en cours d'envoi : les boutons attendent. */
  busy: boolean;
  /** Le dernier « Lancer maintenant » : `true` parti, `false` interrupteur fermé, `null` pas lancé. */
  lastRun: boolean | null;
}

/**
 * L'écran « Sources » : playlists suivies, répartition du pool par années, rythme des suggestions. Aucune mutation locale : après chaque
 * action l'écran est relu. Les actions rendent l'erreur (ou `null`) pour que la page la dise à l'endroit voulu.
 */
export const SourcesStore = signalStore(
  withRequestStatus(),
  withState<SourcesState>({ sources: null, checked: null, busy: false, lastRun: null }),
  withMethods((store, api = inject(CatalogueApi), counts = inject(AdminCounts)) => {
    let latest = 0;

    async function load(showPending = true): Promise<void> {
      const mine = ++latest;
      if (showPending) patchState(store, setPending());
      try {
        const sources = await api.getSources();
        if (mine === latest) {
          patchState(store, { sources }, setFulfilled());
          counts.setSourcesAttention(sourcesNeedAttention(sources));
        }
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latest) patchState(store, setError(appError));
      }
    }

    /** Lance une action, relit l'écran si elle a abouti (ou même non : une partie a pu passer) et rend l'erreur, ou `null`. */
    async function act(action: () => Promise<void>, reload = true): Promise<AppError | null> {
      patchState(store, { busy: true });
      let error: AppError | null = null;
      try {
        await action();
      } catch (error_) {
        error = await toAppError(error_);
      }
      patchState(store, { busy: false });
      if (reload) await load(false);
      return error;
    }

    return {
      load: () => load(),

      /** Lit la playlist collée chez Deezer ; la réponse reste dans `checked` jusqu'à « Suivre » ou une autre vérification. */
      check(input: string): Promise<AppError | null> {
        patchState(store, { checked: null });
        return act(async () => patchState(store, { checked: await api.checkPlaylist(input) }), false);
      },
      clearChecked: () => patchState(store, { checked: null }),

      follow(input: string): Promise<AppError | null> {
        return act(async () => {
          await api.followPlaylist(input);
          patchState(store, { checked: null });
        });
      },

      unfollow: (playlistId: number): Promise<AppError | null> => act(() => api.unfollowPlaylist(playlistId)),

      saveSettings: (enabled: boolean, perRun: number): Promise<AppError | null> => act(() => api.updateSourcesSettings(enabled, perRun)),

      async run(): Promise<AppError | null> {
        patchState(store, { lastRun: null });
        return act(async () => patchState(store, { lastRun: await api.runSuggestions() }), false);
      },
    };
  }),
);

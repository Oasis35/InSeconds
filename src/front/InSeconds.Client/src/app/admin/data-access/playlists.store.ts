import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import {
  AdminPlaylist, AdminPlaylistDetail, AdminPlaylistFilters, AdminPlaylistKind, AdminPlaylistView, NO_PLAYLIST_FILTERS, filterPlaylists, ownersOf,
} from '../domain/admin-playlist';
import { AdminPlaylistsApi } from './playlists.api';

type DetailStatus = 'idle' | 'loading' | 'error';

interface PlaylistsState {
  playlists: readonly AdminPlaylist[];
  filters: AdminPlaylistFilters;
  /** La playlist dont la feuille est ouverte (un seul à la fois). */
  selectedId: number | null;
  /** Les fiches déjà lues, par identifiant : elles restent affichées pendant une relecture. */
  details: Readonly<Record<number, AdminPlaylistDetail>>;
  detailStatus: DetailStatus;
  detailError: AppError | null;
  /** Une relance est en cours (le bouton « Actualiser ») ; son refus s'affiche dans la fiche. */
  refreshing: boolean;
  refreshError: AppError | null;
  /** La relance a été prise : la fiche annonce qu'elle se mettra à jour. */
  refreshQueued: boolean;
}

/**
 * L'écran Playlists de l'admin : les playlists déposées (lues à l'ouverture), les filtres (texte, vue, origine, déposant), et la fiche de la playlist
 * ouverte (lue à chaque ouverture). Lecture seule : aucune mutation, aucune écriture.
 */
export const AdminPlaylistsStore = signalStore(
  withRequestStatus(),
  withState<PlaylistsState>({ playlists: [], filters: NO_PLAYLIST_FILTERS, selectedId: null, details: {}, detailStatus: 'idle', detailError: null, refreshing: false, refreshError: null, refreshQueued: false }),
  withComputed(({ playlists, filters, selectedId, details, detailStatus, detailError, refreshing, refreshError, refreshQueued }) => ({
    filtered: computed(() => filterPlaylists(playlists(), filters())),
    owners: computed(() => ownersOf(playlists())),
    problemCount: computed(() => playlists().filter(p => p.problem).length),
    hasFilters: computed(() => {
      const f = filters();
      return f.text.trim() !== '' || f.view !== 'all' || f.origin !== 'all' || f.owner !== null;
    }),
    /** La fiche de la playlist ouverte (`null` tant qu'aucune lecture n'a abouti) et l'état de sa lecture. */
    selectedDetail: computed(() => {
      const id = selectedId();
      return id === null ? null : { detail: details()[id] ?? null, status: detailStatus(), error: detailError(), refreshing: refreshing(), refreshError: refreshError(), refreshQueued: refreshQueued() };
    }),
  })),
  withMethods((store, api = inject(AdminPlaylistsApi)) => {
    let latestLoad = 0;
    let latestDetail = 0;

    return {
      async load(): Promise<void> {
        const mine = ++latestLoad;
        patchState(store, setPending());
        try {
          const playlists = await api.list();
          if (mine === latestLoad) patchState(store, { playlists }, setFulfilled());
        } catch (error) {
          const appError = await toAppError(error);
          if (mine === latestLoad) patchState(store, setError(appError));
        }
      },

      setText: (text: string) => patchState(store, { filters: { ...store.filters(), text } }),
      setView: (view: AdminPlaylistView) => patchState(store, { filters: { ...store.filters(), view } }),
      setOrigin: (origin: 'all' | AdminPlaylistKind) => patchState(store, { filters: { ...store.filters(), origin } }),
      /** Ne garde que les playlists de ce déposant ; `null` les remet toutes. */
      setOwner: (owner: string | null) => patchState(store, { filters: { ...store.filters(), owner } }),
      clearFilters: () => patchState(store, { filters: NO_PLAYLIST_FILTERS }),

      /** Ouvre la fiche d'une playlist (et la relit), ou la ferme avec `null`. */
      async show(id: number | null): Promise<void> {
        if (id === store.selectedId()) return;
        await read(id);
      },

      /**
       * « Actualiser » : relance la vérification de la playlist ouverte, puis relit la fiche et la liste après un court délai (la vérification passe par une file
       * côté serveur). Un refus (trop tôt, file pleine) se garde dans `refreshError`.
       */
      async refresh(): Promise<void> {
        const id = store.selectedId();
        if (id === null || store.refreshing()) return;
        patchState(store, { refreshing: true, refreshError: null, refreshQueued: false });
        try {
          await api.refresh(id);
          patchState(store, { refreshing: false, refreshQueued: store.selectedId() === id });
        } catch (error) {
          const appError = await toAppError(error);
          patchState(store, { refreshing: false, refreshError: store.selectedId() === id ? appError : null });
        }
      },

      /** Relit la fiche ouverte (« Réessayer » après un échec). */
      async reloadDetail(): Promise<void> {
        const id = store.selectedId();
        if (id !== null) await read(id);
      },
    };

    async function read(id: number | null): Promise<void> {
      const mine = ++latestDetail;
      patchState(store, { refreshError: null, refreshQueued: false });
      if (id === null) {
        patchState(store, { selectedId: null, detailStatus: 'idle', detailError: null });
        return;
      }
      patchState(store, { selectedId: id, detailStatus: 'loading', detailError: null });
      try {
        const detail = await api.find(id);
        if (mine === latestDetail) patchState(store, { details: { ...store.details(), [id]: detail }, detailStatus: 'idle' });
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latestDetail) patchState(store, { detailStatus: 'error', detailError: appError });
      }
    }
  }),
);

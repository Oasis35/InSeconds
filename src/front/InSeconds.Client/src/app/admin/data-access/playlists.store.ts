import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import {
  AdminDeletedPlaylist, AdminPlaylist, AdminPlaylistDetail, AdminPlaylistFilters, AdminPlaylistKind, AdminPlaylistView, AdminRefreshRun, AdminRefreshRunDetail, NO_PLAYLIST_FILTERS, filterPlaylists, ownersOf,
} from '../domain/admin-playlist';
import { AdminPlaylistsApi } from './playlists.api';

type DetailStatus = 'idle' | 'loading' | 'error';

interface PlaylistsState {
  playlists: readonly AdminPlaylist[];
  /** Les playlists supprimées par leur créateur, gardées pour l'admin (lues avec la liste ; une lecture qui échoue laisse la liste vide). */
  deleted: readonly AdminDeletedPlaylist[];
  /** L'identifiant de la playlist supprimée en cours d'effacement, et le refus du dernier effacement. */
  erasing: number | null;
  eraseError: AppError | null;
  filters: AdminPlaylistFilters;
  /** La playlist dont la page est ouverte (une seule à la fois). */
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
  /** Le titre de la fiche ouverte est en train d'être masqué ou rétabli ; son refus s'affiche dans la fiche. */
  masking: boolean;
  maskError: AppError | null;
  /** Le journal de la playlist ouverte, lu quand l'historique s'ouvre ; `null` tant qu'il n'est pas lu. */
  history: readonly AdminRefreshRun[] | null;
  historyStatus: DetailStatus;
  historyError: AppError | null;
  /** La ligne du journal dont le détail est ouvert, et ce détail une fois lu. */
  openRunId: number | null;
  runDetail: AdminRefreshRunDetail | null;
  runError: AppError | null;
}

/**
 * La liste des playlists de l'admin et la page de l'une d'elles : les playlists déposées (lues à l'ouverture), les filtres (texte, vue, origine, déposant), et la fiche de la playlist
 * ouverte (lue à chaque ouverture). Les écritures : relancer une vérification, masquer ou rétablir un titre, effacer une playlist supprimée.
 */
export const AdminPlaylistsStore = signalStore(
  withRequestStatus(),
  withState<PlaylistsState>({ playlists: [], deleted: [], erasing: null, eraseError: null, filters: NO_PLAYLIST_FILTERS, selectedId: null, details: {}, detailStatus: 'idle', detailError: null, refreshing: false, refreshError: null, refreshQueued: false, masking: false, maskError: null,
    history: null, historyStatus: 'idle', historyError: null, openRunId: null, runDetail: null, runError: null }),
  withComputed(({ playlists, filters, selectedId, details, detailStatus, detailError, refreshing, refreshError, refreshQueued, masking, maskError, history, historyStatus, historyError, openRunId, runDetail, runError }) => ({
    filtered: computed(() => filterPlaylists(playlists(), filters())),
    owners: computed(() => ownersOf(playlists())),
    problemCount: computed(() => playlists().filter(p => p.problem).length),
    hasFilters: computed(() => {
      const f = filters();
      return f.text.trim() !== '' || f.view !== 'all' || f.origin !== 'all' || f.owner !== null;
    }),
    /** Le journal de la playlist ouverte : ses lignes, l'état de sa lecture, et le détail de la ligne ouverte. */
    journal: computed(() => ({ runs: history(), status: historyStatus(), error: historyError(), openRunId: openRunId(), runDetail: runDetail(), runError: runError() })),
    /** La fiche de la playlist ouverte (`null` tant qu'aucune lecture n'a abouti) et l'état de sa lecture. */
    selectedDetail: computed(() => {
      const id = selectedId();
      return id === null ? null : { detail: details()[id] ?? null, status: detailStatus(), error: detailError(), refreshing: refreshing(), refreshError: refreshError(), refreshQueued: refreshQueued(), masking: masking(), maskError: maskError() };
    }),
  })),
  withMethods((store, api = inject(AdminPlaylistsApi)) => {
    let latestLoad = 0;
    let latestDetail = 0;
    let polling = false;

    async function readList(): Promise<void> {
      const mine = ++latestLoad;
      try {
        const [playlists, deleted] = await Promise.all([api.list(), api.deleted().catch(() => null)]);
        // Une lecture des supprimées qui échoue garde ce qui était affiché : elle n'empêche pas de lire les playlists.
        if (mine === latestLoad) patchState(store, deleted === null ? { playlists } : { playlists, deleted }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latestLoad) patchState(store, setError(appError));
      }
    }

    async function load(): Promise<void> {
      patchState(store, setPending());
      await readList();
    }

    return {
      load,

      /** À l'ouverture de la liste : la première lecture passe par l'état de chargement, les suivantes (un retour de la fiche) gardent la liste à l'écran. */
      open: (): Promise<void> => (store.isFulfilled() ? readList() : load()),

      /** « Supprimer définitivement » : efface la playlist supprimée, puis la retire de la liste ; un refus se garde dans `eraseError`. */
      async eraseDeleted(playlistId: number): Promise<void> {
        if (store.erasing() !== null) return;
        patchState(store, { erasing: playlistId, eraseError: null });
        try {
          await api.eraseDeleted(playlistId);
          patchState(store, { erasing: null, deleted: store.deleted().filter(d => d.playlistId !== playlistId) });
        } catch (error) {
          const appError = await toAppError(error);
          // 404 : elle n'existe plus (effacée par la purge ou une autre session) ou un joueur l'a redéposée : elle n'a plus rien à faire dans cette liste.
          patchState(store, { erasing: null, eraseError: appError, deleted: appError.status === 404 ? store.deleted().filter(d => d.playlistId !== playlistId) : store.deleted() });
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

      /** « Masquer le titre » ou « Rétablir le titre » de la playlist ouverte, puis relit la liste (le masque vaut pour tous ses déposants) et la fiche. */
      async setTitleMasked(masked: boolean): Promise<void> {
        const id = store.selectedId();
        if (id === null || store.masking()) return;
        patchState(store, { masking: true, maskError: null });
        try {
          await api.setTitleMasked(id, masked);
        } catch (error) {
          const appError = await toAppError(error);
          patchState(store, { masking: false, maskError: store.selectedId() === id ? appError : null });
          return;
        }
        // Une lecture partie avant l'écriture dirait l'ancien titre : les jetons la font ignorer.
        const mineDetail = ++latestDetail;
        // La liste pas encore lue (page ouverte par un lien) n'a rien à corriger ; si sa première lecture court, elle repart après l'écriture.
        const listKnown = store.isFulfilled();
        if (store.isPending()) void readList();
        const mineLoad = listKnown ? ++latestLoad : latestLoad;
        const [detail, playlists] = await Promise.all([api.find(id).catch(() => null), listKnown ? api.list().catch(() => null) : null]);
        patchState(store, { masking: false });
        if (playlists !== null && mineLoad === latestLoad) patchState(store, { playlists }, setFulfilled());
        if (mineDetail !== latestDetail) return;
        const known = store.details()[id];
        // La relecture a échoué : le masque est posé quand même, la fiche le dit.
        if (detail !== null) keep(id, detail);
        else if (known) keep(id, { ...known, playlist: { ...known.playlist, titleMasked: masked } });
        if (store.detailStatus() === 'loading') patchState(store, { detailStatus: 'idle' });
      },

      /** Lit le journal de la playlist ouverte (à l'ouverture de l'historique, ou « Réessayer »). */
      async loadHistory(): Promise<void> {
        const id = store.selectedId();
        if (id === null || store.historyStatus() === 'loading') return;
        patchState(store, { historyStatus: 'loading', historyError: null });
        try {
          const runs = await api.history(id);
          if (store.selectedId() === id) patchState(store, { history: runs, historyStatus: 'idle' });
        } catch (error) {
          const appError = await toAppError(error);
          if (store.selectedId() === id) patchState(store, { historyStatus: 'error', historyError: appError });
        }
      },

      /** Ouvre le détail d'une ligne du journal (ou le ferme avec `null`) ; le détail est relu à chaque ouverture. */
      async openRun(runId: number | null): Promise<void> {
        const id = store.selectedId();
        patchState(store, { openRunId: runId, runDetail: null, runError: null });
        if (id === null || runId === null) return;
        try {
          const detail = await api.run(id, runId);
          if (store.selectedId() === id && store.openRunId() === runId) patchState(store, { runDetail: detail });
        } catch (error) {
          const appError = await toAppError(error);
          if (store.selectedId() === id && store.openRunId() === runId) patchState(store, { runError: appError });
        }
      },

      /** Relit la fiche ouverte (« Réessayer » après un échec). */
      async reloadDetail(): Promise<void> {
        const id = store.selectedId();
        if (id !== null) await read(id);
      },

      /**
       * Relit la fiche ouverte en silence, pendant qu'une recherche tourne : rien d'autre ne change à l'écran, une relecture à la fois, et un échec est ignoré (la
       * relecture suivante réessaie).
       */
      async poll(): Promise<void> {
        const id = store.selectedId();
        if (id === null || polling || store.detailStatus() === 'loading') return;
        polling = true;
        const mine = latestDetail;
        try {
          const detail = await api.find(id);
          if (mine === latestDetail) keep(id, detail);
        } catch (error) {
          // Coupure ou serveur en panne : la fiche déjà lue reste affichée, la prochaine relecture réessaie. Un refus (purgée, droit retiré, session finie) est définitif.
          const appError = await toAppError(error);
          if (mine === latestDetail && isFinal(appError)) {
            forget(id);
            patchState(store, { detailStatus: 'error', detailError: appError });
          }
        } finally {
          polling = false;
        }
      },
    };

    /** Garde la fiche lue, et sa ligne dans la liste : les deux disent la même chose. */
    function keep(id: number, detail: AdminPlaylistDetail): void {
      patchState(store, {
        details: { ...store.details(), [id]: detail },
        playlists: store.playlists().map(p => (p.id === detail.playlist.id ? detail.playlist : p)),
      });
    }

    async function read(id: number | null): Promise<void> {
      const mine = ++latestDetail;
      patchState(store, { refreshError: null, refreshQueued: false, maskError: null });
      // Une autre playlist : son journal est à lire. La même relue (« Actualiser », « Réessayer ») garde le sien.
      if (id !== store.selectedId()) patchState(store, { history: null, historyStatus: 'idle', historyError: null, openRunId: null, runDetail: null, runError: null });
      if (id === null) {
        patchState(store, { selectedId: null, detailStatus: 'idle', detailError: null });
        return;
      }
      patchState(store, { selectedId: id, detailStatus: 'loading', detailError: null });
      try {
        const detail = await api.find(id);
        if (mine !== latestDetail) return;
        keep(id, detail);
        patchState(store, { detailStatus: 'idle' });
      } catch (error) {
        const appError = await toAppError(error);
        if (mine !== latestDetail) return;
        // Un refus définitif retire la fiche déjà lue ; une panne la garde, l'erreur se dit à côté.
        if (id !== null && isFinal(appError)) forget(id);
        patchState(store, { detailStatus: 'error', detailError: appError });
      }
    }

    /** Un refus (playlist purgée, droit retiré, session finie), qu'une nouvelle lecture ne changerait pas ; une coupure, une panne ou une limite de débit passent. */
    function isFinal(error: AppError): boolean {
      return error.status >= 400 && error.status < 500 && error.status !== 429;
    }

    function forget(id: number): void {
      const { [id]: _gone, ...details } = store.details();
      patchState(store, { details });
    }
  }),
);

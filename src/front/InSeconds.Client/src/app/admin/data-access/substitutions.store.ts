import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import {
  AdminSubstitution, NO_SUBSTITUTION_COUNTS, NO_SUBSTITUTION_FILTERS, SubstitutionCounts, SubstitutionFilters, SubstitutionPlaylistFilter, SubstitutionView, filtersForPlaylist,
} from '../domain/admin-substitution';
import { AdminSubstitutionsApi } from './substitutions.api';

/** Lignes par page de la liste. */
export const SUBSTITUTIONS_PAGE_SIZE = 30;
/** Le délai avant de relire la liste après une frappe dans le champ de recherche. */
const TEXT_DEBOUNCE_MS = 300;

interface SubstitutionsState {
  items: readonly AdminSubstitution[];
  total: number;
  counts: SubstitutionCounts;
  /** La playlist à laquelle la liste est limitée, telle que le serveur l'a rendue ; `null` sans filtre (ou avant la première réponse). */
  playlist: SubstitutionPlaylistFilter | null;
  filters: SubstitutionFilters;
  page: number;
  /** La ligne dont une décision est en cours (un seul clic à la fois). */
  actingId: number | null;
  /** Le refus de la dernière décision (409, 404…), à afficher au-dessus de la liste. */
  actionError: AppError | null;
}

/**
 * La revue des remplacements : la liste (lue à l'ouverture, relue après chaque décision et chaque changement de filtre), les compteurs-filtres, la page.
 * Aucune mutation locale : une décision rend la main puis relit.
 */
export const AdminSubstitutionsStore = signalStore(
  withRequestStatus(),
  withState<SubstitutionsState>({ items: [], total: 0, counts: NO_SUBSTITUTION_COUNTS, playlist: null, filters: NO_SUBSTITUTION_FILTERS, page: 1, actingId: null, actionError: null }),
  withComputed(({ total, filters }) => ({
    pageCount: computed(() => (filters().sample ? 1 : Math.max(1, Math.ceil(total() / SUBSTITUTIONS_PAGE_SIZE)))),
    hasFilters: computed(() => filters().closeOnly || filters().text.trim() !== '' || filters().view !== (filters().playlist === null ? 'toReview' : 'all') || filters().sample),
  })),
  withMethods((store, api = inject(AdminSubstitutionsApi)) => {
    let latest = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const read = async (): Promise<void> => {
      const mine = ++latest;
      patchState(store, setPending());
      try {
        const result = await api.list(store.filters(), store.page(), SUBSTITUTIONS_PAGE_SIZE);
        if (mine !== latest) return;
        // La dernière ligne d'une dernière page vient d'être décidée : la page n'existe plus, on reprend la dernière.
        if (result.items.length === 0 && result.total > 0 && !store.filters().sample && store.page() > 1) {
          patchState(store, { page: Math.max(1, Math.ceil(result.total / SUBSTITUTIONS_PAGE_SIZE)) });
          return read();
        }
        patchState(store, { items: result.items, total: result.total, counts: result.counts, playlist: result.playlist }, setFulfilled());
      } catch (error) {
        const appError = await toAppError(error);
        if (mine === latest) patchState(store, setError(appError));
      }
    };

    const refilter = (filters: SubstitutionFilters): Promise<void> => {
      patchState(store, { filters, page: 1, actionError: null });
      return read();
    };

    const act = async (id: number, action: (id: number) => Promise<void>): Promise<void> => {
      if (store.actingId() !== null) return;
      patchState(store, { actingId: id, actionError: null });
      try {
        await action(id);
        patchState(store, { actingId: null });
      } catch (error) {
        patchState(store, { actingId: null, actionError: await toAppError(error) });
      }
      await read();
    };

    return {
      load: read,
      /** Ouvre la revue sur une playlist (l'identifiant de sa fiche) ou sur toutes (`null`), et relit : l'adresse `?playlist=` le dit. */
      openPlaylist(playlist: number | null): Promise<void> {
        patchState(store, { playlist: null });
        return refilter(filtersForPlaylist(playlist));
      },
      setView: (view: SubstitutionView) => refilter({ ...store.filters(), view, sample: false }),
      setCloseOnly: (closeOnly: boolean) => refilter({ ...store.filters(), closeOnly }),
      /** Le texte de la recherche : la liste est relue 300 ms après la dernière frappe. */
      setText(text: string): void {
        patchState(store, { filters: { ...store.filters(), text }, page: 1, actionError: null });
        if (timer !== null) clearTimeout(timer);
        timer = setTimeout(() => { timer = null; void read(); }, TEXT_DEBOUNCE_MS);
      },
      /** L'échantillon à relire (les plus risqués d'abord, puis au hasard) ; il ne connaît ni le texte ni « versions proches », qu'il remet à zéro. Un second appel en tire un autre. */
      sample: () => refilter({ ...filtersForPlaylist(store.filters().playlist), view: 'toReview', sample: true }),
      /** Retire les filtres de la liste ; la playlist, elle, se retire à part (son bandeau). */
      clearFilters: () => refilter(filtersForPlaylist(store.filters().playlist)),
      setPage(page: number): Promise<void> {
        patchState(store, { page: Math.max(1, Math.min(page, store.pageCount())), actionError: null });
        return read();
      },
      confirm: (id: number) => act(id, i => api.confirm(i)),
      reject: (id: number) => act(id, i => api.reject(i)),
      restore: (id: number) => act(id, i => api.restore(i)),
      /**
       * « Changer » : pose le remplaçant choisi à la main, puis relit la liste. Rend l'erreur à afficher dans la fenêtre (extrait absent, Deezer sans réponse, titre déjà
       * remplacé), ou `null`.
       */
      async replace(id: number, deezerTrackId: number): Promise<AppError | null> {
        patchState(store, { actingId: id, actionError: null });
        try {
          await api.replace(id, deezerTrackId);
        } catch (error) {
          patchState(store, { actingId: null });
          return toAppError(error);
        }
        patchState(store, { actingId: null });
        await read();
        return null;
      },
      dismissError: () => patchState(store, { actionError: null }),
      cancelPendingRead(): void {
        if (timer !== null) { clearTimeout(timer); timer = null; }
      },
    };
  }),
  withHooks({
    onDestroy(store) {
      store.cancelPendingRead();
    },
  }),
);


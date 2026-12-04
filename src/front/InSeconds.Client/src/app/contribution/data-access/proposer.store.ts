import { DestroyRef, inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { ContribTrack, PREVIEW_URL_MAX_AGE_MS, isSearchable } from '../domain/contrib-track';
import { ContributionApi } from './contribution.api';

/** Une ligne : en cours d'envoi, reçue, ou en échec (le bouton redevient « Proposer »). */
export type ProposalStatus = 'sending' | 'received' | 'error';

export const SEARCH_DEBOUNCE_MS = 300;

interface ProposerState {
  /** Les propositions sont-elles ouvertes ? `null` tant que l'API n'a pas répondu. */
  open: boolean | null;
  query: string;
  results: readonly ContribTrack[];
  searching: boolean;
  searchError: AppError | null;
  /** Par morceau : l'avancement de sa proposition (absent : pas encore proposé). */
  statuses: Readonly<Record<number, ProposalStatus>>;
  /** Pourquoi la proposition d'une ligne a échoué, pour son message. */
  errors: Readonly<Record<number, AppError>>;
}

/**
 * L'écran « Proposer » : l'état de l'interrupteur des propositions (fermé : pas de recherche), la recherche Deezer (attente de 300 ms après la dernière frappe, une réponse périmée est ignorée) et la proposition
 * d'un résultat. « Reçu » est la seule réponse (piège 54) : le store ne sait rien du pool. Les adresses d'extrait expirent au bout de
 * 15 minutes (piège 14) : `previewUrlOf` relance la recherche si elles sont trop vieilles.
 */
export const ProposerStore = signalStore(
  withState<ProposerState>({ open: null, query: '', results: [], searching: false, searchError: null, statuses: {}, errors: {} }),
  withMethods((store, api = inject(ContributionApi), destroyRef = inject(DestroyRef)) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Numéro de la dernière recherche lancée : la réponse d'une plus ancienne n'écrit plus rien. */
    let latest = 0;
    let searchedAt = 0;
    destroyRef.onDestroy(() => clearTimeout(timer));

    const run = async (text: string, generation: number): Promise<ContribTrack[] | null> => {
      try {
        const results = await api.search(text);
        if (generation !== latest) return null;
        searchedAt = Date.now();
        patchState(store, { results, searching: false, searchError: null });
        return results;
      } catch (error) {
        const appError = await toAppError(error);
        if (generation === latest) patchState(store, { results: [], searching: false, searchError: appError });
        return null;
      }
    };

    const setStatus = (id: number, status: ProposalStatus, error: AppError | null = null) => {
      const errors = { ...store.errors() };
      if (error) errors[id] = error;
      else delete errors[id];
      patchState(store, { statuses: { ...store.statuses(), [id]: status }, errors });
    };

    return {
      /**
       * Demande si les propositions sont ouvertes. Si la réponse n'arrive pas, l'écran reste utilisable (ouvert) : la recherche dira elle-même
       * si Deezer est en panne.
       */
      async loadStatus(): Promise<void> {
        try {
          patchState(store, { open: await api.proposalsOpen() });
        } catch {
          patchState(store, { open: true });
        }
      },

      setQuery(query: string): void {
        patchState(store, { query });
        clearTimeout(timer);
        const generation = ++latest;
        const text = query.trim();
        if (!isSearchable(query)) {
          patchState(store, { results: [], searching: false, searchError: null });
          return;
        }
        patchState(store, { searching: true });
        timer = setTimeout(() => void run(text, generation), SEARCH_DEBOUNCE_MS);
      },

      /** « Réessayer » après une panne de Deezer : relance tout de suite la recherche en cours. */
      retry(): void {
        const text = store.query().trim();
        if (!isSearchable(store.query())) return;
        clearTimeout(timer);
        patchState(store, { searching: true, searchError: null });
        void run(text, ++latest);
      },

      /** Propose ce morceau. Une ligne déjà reçue ou en cours d'envoi ne repart pas. */
      async propose(track: ContribTrack): Promise<void> {
        const status = store.statuses()[track.deezerTrackId];
        if (status === 'sending' || status === 'received') return;
        setStatus(track.deezerTrackId, 'sending');
        try {
          await api.propose(track.deezerTrackId);
          setStatus(track.deezerTrackId, 'received');
        } catch (error) {
          setStatus(track.deezerTrackId, 'error', await toAppError(error));
        }
      },

      /**
       * L'adresse d'extrait à jouer pour ce morceau : celle de la recherche, ou, si elle date de plus de 10 minutes, une adresse fraîche
       * (la recherche est relancée et le morceau retrouvé par son identifiant). `null` si Deezer ne le redonne pas.
       */
      async previewUrlOf(track: ContribTrack): Promise<string | null> {
        if (Date.now() - searchedAt < PREVIEW_URL_MAX_AGE_MS) return track.previewUrl;
        // Sans toucher à la liste : un échec de Deezer ici ne doit pas la vider, l'extrait ne se joue simplement pas.
        try {
          const fresh = await api.search(store.query().trim());
          searchedAt = Date.now();
          return fresh.find(item => item.deezerTrackId === track.deezerTrackId)?.previewUrl ?? null;
        } catch {
          return null;
        }
      },
    };
  }),
);

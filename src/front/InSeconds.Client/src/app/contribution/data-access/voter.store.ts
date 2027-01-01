import { DestroyRef, computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { VoteChoice, VoteTrack, seriesPosition, toVoteCount } from '../domain/vote';
import { ContributionApi } from './contribution.api';
import { VoteCountService } from './vote-count.service';

/** « Annuler » reste offert ce temps après une voix. */
export const UNDO_WINDOW_MS = 6000;

interface VoterState {
  tracks: readonly VoteTrack[];
  /** Les morceaux sans voix à la lecture de la liste : la série que « 1 sur 3 » compte. */
  batch: readonly number[];
  loading: boolean;
  loadError: AppError | null;
  /** Le morceau dont la voix est rouverte (« Changer mon vote », « Annuler »). */
  editingId: number | null;
  /** Le morceau qui vient d'être voté : « Annuler » est offert quelques secondes. */
  undoId: number | null;
  /** Le titre d'un morceau que l'API vient de dire hors du vote (404) : la carte a changé sans le joueur, on le lui dit, sans raison. */
  goneTitle: string | null;
  sending: boolean;
  voteError: AppError | null;
}

/**
 * L'écran « À voter » : la liste des morceaux, la carte en cours (le premier sans voix, ou celui qu'on rouvre), un tap qui enregistre et passe
 * au suivant. Le serveur ne sait pas retirer une voix : « Annuler » rouvre la carte pour la corriger, la voix déjà posée reste valable tant qu'on
 * n'en pose pas une autre. Un morceau qui n'est plus au vote (404) sort de la liste, l'écran dit son titre (`goneTitle`), jamais la raison (piège 54).
 */
export const VoterStore = signalStore(
  withState<VoterState>({ tracks: [], batch: [], loading: false, loadError: null, editingId: null, undoId: null, goneTitle: null, sending: false, voteError: null }),
  withComputed(store => {
    const current = computed(() => {
      const editing = store.editingId();
      if (editing !== null) return store.tracks().find(track => track.candidateId === editing) ?? null;
      return store.tracks().find(track => track.myChoice === null) ?? null;
    });
    return {
      current,
      /** La place de la carte en cours dans la série ; `null` : on corrige une voix, rien à compter. */
      position: computed(() => seriesPosition(store.tracks(), store.batch(), current())),
      /** Les morceaux déjà votés (hors carte en cours). */
      voted: computed(() => store.tracks().filter(track => track.myChoice !== null && track.candidateId !== current()?.candidateId)),
      empty: computed(() => !store.loading() && store.loadError() === null && store.tracks().length === 0),
      allVoted: computed(() => !store.loading() && store.tracks().length > 0 && current() === null),
    };
  }),
  withMethods((store, api = inject(ContributionApi), count = inject(VoteCountService), destroyRef = inject(DestroyRef)) => {
    let undoTimer: ReturnType<typeof setTimeout> | undefined;
    destroyRef.onDestroy(() => clearTimeout(undoTimer));

    const sync = (tracks: readonly VoteTrack[]) => {
      patchState(store, { tracks });
      count.set(toVoteCount(tracks));
    };

    const remove = (track: VoteTrack) => {
      sync(store.tracks().filter(item => item.candidateId !== track.candidateId));
      patchState(store, { goneTitle: track.title });
    };

    const edit = (candidateId: number) => {
      clearTimeout(undoTimer);
      patchState(store, { editingId: candidateId, undoId: null, goneTitle: null, voteError: null });
    };

    return {
      async load(): Promise<void> {
        patchState(store, { loading: true, loadError: null });
        try {
          const tracks = await api.listVotes();
          sync(tracks);
          patchState(store, { loading: false, batch: tracks.filter(track => track.myChoice === null).map(track => track.candidateId) });
        } catch (error) {
          patchState(store, { loading: false, loadError: await toAppError(error) });
        }
      },

      /** L'adresse d'extrait fraîche du morceau (une par écoute : piège 14) ; `null` si le morceau n'est plus au vote ou sans extrait. */
      async previewUrlOf(track: VoteTrack): Promise<string | null> {
        patchState(store, { goneTitle: null });
        try {
          return await api.votePreviewUrl(track.candidateId);
        } catch (error) {
          const appError = await toAppError(error);
          if (appError.status === 404) {
            remove(track);
            // Le morceau retiré était rouvert ou annulable : sans cela, plus de carte du tout.
            if (store.editingId() === track.candidateId) patchState(store, { editingId: null });
            if (store.undoId() === track.candidateId) patchState(store, { undoId: null });
          }
          return null;
        }
      },

      /** Pose la voix ; rend `true` si le serveur l'a reçue. */
      async vote(track: VoteTrack, choice: VoteChoice): Promise<boolean> {
        if (store.sending()) return false;
        clearTimeout(undoTimer);
        patchState(store, { sending: true, voteError: null, undoId: null, goneTitle: null });
        try {
          await api.castVote(track.candidateId, choice);
          sync(store.tracks().map(item => (item.candidateId === track.candidateId ? { ...item, myChoice: choice } : item)));
          patchState(store, { sending: false, editingId: null, undoId: store.tracks().some(item => item.candidateId === track.candidateId) ? track.candidateId : null });
          undoTimer = setTimeout(() => patchState(store, { undoId: null }), UNDO_WINDOW_MS);
          return true;
        } catch (error) {
          const appError = await toAppError(error);
          if (appError.status === 404) {
            remove(track);
            patchState(store, { sending: false, editingId: null, voteError: null });
          } else {
            patchState(store, { sending: false, voteError: appError });
          }
          return false;
        }
      },

      /** Rouvre la carte d'un morceau déjà voté. */
      edit,

      /** « Annuler » : rouvre le morceau qu'on vient de voter. */
      undo(): void {
        const id = store.undoId();
        if (id !== null) edit(id);
      },
    };
  }),
);

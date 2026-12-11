import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { AppError, toAppError } from '../../core/errors/app-error';
import { setError, setFulfilled, setPending, withRequestStatus } from '../../core/store/with-request-status';
import { ContributionsSettings, VotesSettings } from '../domain/contributions';
import { CheckedPlaylist, Sources, sourcesNeedAttention } from '../domain/sources';
import { VideoRefusal } from '../domain/videos';
import { AdminCounts } from './admin-counts';
import { CatalogueApi } from './catalogue.api';

interface SourcesState {
  sources: Sources | null;
  /** Les réglages des propositions des contributeurs (interrupteur, plafond du sas) et leur semaine ; `null` tant qu'ils ne sont pas lus. */
  contributions: ContributionsSettings | null;
  /** Les réglages du vote (plafond ouvert, minimum de voix) ; `null` tant qu'ils ne sont pas lus. */
  votes: VotesSettings | null;
  /** Ce que Deezer a répondu pour la playlist collée (« Vérifier ») ; `null` : rien de vérifié. */
  checked: CheckedPlaylist | null;
  /** Une action en cours d'envoi : les boutons attendent. */
  busy: boolean;
  /** Le dernier « Lancer maintenant » : `true` parti, `false` interrupteur fermé, `null` pas lancé. */
  lastRun: boolean | null;
  /** Le dernier « Relire les fans » : le nombre de candidats mis en file ; `null` : pas lancé. */
  fansQueued: number | null;
  /** Le dernier « Chercher les clips maintenant » : le nombre de candidats traités ; `null` : pas lancé, ou refusé (voir `clipsRefusal`). */
  clipsFound: number | null;
  /** Le refus attendu du dernier « Chercher les clips » (quota épuisé, clé absente) ; `null` : aucun. */
  clipsRefusal: VideoRefusal | null;
}

/**
 * L'écran « Sources » : playlists suivies, répartition du pool par années, rythme des suggestions. Aucune mutation locale : après chaque
 * action l'écran est relu. Les actions rendent l'erreur (ou `null`) pour que la page la dise à l'endroit voulu.
 */
export const SourcesStore = signalStore(
  withRequestStatus(),
  withState<SourcesState>({ sources: null, contributions: null, votes: null, checked: null, busy: false, lastRun: null, fansQueued: null, clipsFound: null, clipsRefusal: null }),
  withMethods((store, api = inject(CatalogueApi), counts = inject(AdminCounts)) => {
    let latest = 0;

    async function load(showPending = true): Promise<void> {
      const mine = ++latest;
      if (showPending) patchState(store, setPending());
      try {
        // Les réglages des contributeurs sont une tuile à part : leur échec ne vide pas le reste de l'écran.
        const [sources, contributions, votes] = await Promise.all([
          api.getSources(), api.getContributionsSettings().catch(() => null), api.getVotesSettings().catch(() => null),
        ]);
        if (mine === latest) {
          patchState(store, { sources, contributions, votes }, setFulfilled());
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
      // `busy` ne retombe qu'une fois l'écran relu : sinon un second clic part avec les valeurs d'avant l'enregistrement.
      if (reload) await load(false);
      patchState(store, { busy: false });
      return error;
    }

    return {
      /** Lit l'écran. Une lecture demandée (ouverture, « Réessayer ») oublie le dernier « Chercher les clips » : un quota épuisé la veille ne doit pas rester affiché. */
      load: () => {
        patchState(store, { clipsFound: null, clipsRefusal: null });
        return load();
      },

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

      /** L'interrupteur général des clips YouTube et celui de la recherche automatique. */
      saveYoutube: (enabled: boolean, findClipsEnabled: boolean): Promise<AppError | null> => act(() => api.updateYoutubeSettings(enabled, findClipsEnabled)),

      /** Ouvre ou ferme les propositions des contributeurs et fixe le plafond du sas. */
      saveContributions: (enabled: boolean, maxSasToTreat: number): Promise<AppError | null> =>
        act(() => api.updateContributionsSettings(enabled, maxSasToTreat)),

      /** Fixe le plafond de morceaux ouverts et le minimum de voix. */
      saveVotes: (maxOpen: number, minVotes: number): Promise<AppError | null> =>
        act(() => api.updateVotesSettings(maxOpen, minVotes)),

      /** Remet à la lecture les candidats sans fans d'artiste ; la lecture se fait en arrière-plan, l'écran est relu. */
      async rereadFans(): Promise<AppError | null> {
        patchState(store, { fansQueued: null });
        return act(async () => patchState(store, { fansQueued: await api.rereadCandidateFans() }));
      },

      /** Lance la recherche des clips des candidats en attente ; l'écran est relu (le compte des recherches du jour a changé). */
      async findClips(): Promise<AppError | null> {
        patchState(store, { clipsFound: null, clipsRefusal: null });
        return act(async () => {
          const outcome = await api.findClips();
          patchState(store, outcome.ok ? { clipsFound: outcome.value, clipsRefusal: null } : { clipsFound: null, clipsRefusal: outcome.refusal });
        });
      },

      async run(): Promise<AppError | null> {
        patchState(store, { lastRun: null });
        return act(async () => patchState(store, { lastRun: await api.runSuggestions() }), false);
      },
    };
  }),
);

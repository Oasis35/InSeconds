import { inject } from '@angular/core';
import { patchState, signalStoreFeature, type, withMethods, withState } from '@ngrx/signals';
import { Candidate } from '../domain/candidates';
import { VideoDetail } from '../domain/videos';
import { CatalogueApi } from './catalogue.api';

/**
 * Les détails d'une vidéo (panneau) arrivent par une lecture à part : un clip trouvé après l'ouverture de la page a son identifiant (la liste le dit) mais pas
 * encore son détail, et une première lecture qui a échoué n'a rien rendu. Tant que c'est le cas, les vidéos sont relues à chaque relecture de la liste, ce
 * nombre de fois au plus (une vidéo vraiment disparue ne fait pas sonder sans fin).
 */
export const CANDIDATES_VIDEOS_GRACE_POLLS = 5;

interface VideosState {
  /** Les vidéos YouTube lues, par candidat ; une vidéo absente a disparu de YouTube. */
  videoDetails: ReadonlyMap<number, VideoDetail>;
  /** YouTube est branché (clé et interrupteur) : sinon rien de YouTube à l'écran. */
  videosConfigured: boolean;
  /** YouTube n'a pas répondu à la dernière lecture : les valeurs gardées restent affichées. */
  videosUnavailable: boolean;
  /** Des détails de vidéo sont attendus : une lecture est en cours ou une relecture est prévue (le budget n'est pas épuisé). Faux : l'absence d'un détail est une réponse (`videosUnavailable` : YouTube ne répond pas ; sinon la vidéo a disparu). */
  videosPending: boolean;
}

/**
 * La lecture des vidéos du sas, à part de celle de la liste : `videosConfigured` est faux tant qu'aucune lecture n'a réussi, y compris quand la **première** lecture échoue
 * (erreur HTTP ou réseau) : YouTube est alors caché, et on réessaie (au plus `CANDIDATES_VIDEOS_GRACE_POLLS` fois, le budget ne se remet qu'à `resetVideoRetries`, c'est-à-dire à
 * l'ouverture) : si la panne dure, YouTube reste caché jusqu'à la réouverture de l'écran. Quand YouTube est fermé (`configured` faux), aucune relecture de plus. Une réponse 200
 * `configured` et `unavailable` garde YouTube visible : les pastilles viennent de l'état du candidat, les détails se montrent en chargement, puis (budget épuisé) indisponibles.
 *
 * Elle ne programme aucun sondage : c'est la liste qui sonde (`videosComing`, `startDueRetry`), et `readVideos` dit si la lecture vient d'échouer pour que l'appelant reprogramme.
 */
export function withCandidateVideos() {
  return signalStoreFeature(
    { state: type<{ candidates: readonly Candidate[] }>() },
    withState<VideosState>({ videoDetails: new Map<number, VideoDetail>(), videosConfigured: false, videosUnavailable: false, videosPending: false }),
    withMethods((store, api = inject(CatalogueApi)) => {
      let latestVideos = 0;
      // Vrai dès que la première lecture des vidéos a fini (réussie ou non) ; avant, seule l'ouverture de la page les lit.
      let videosRead = false;
      let videosFailed = false;
      let videosInflight = false;
      let videoRetriesLeft = 0;

      /** Un candidat a une vidéo sans détail (clip arrivé après l'ouverture, ou vidéo disparue), ou la dernière lecture a échoué. */
      function videosMissing(): boolean {
        if (videosFailed) return true;
        // YouTube fermé (pas de clé, interrupteur éteint) : un identifiant sans détail n'est pas à relire.
        if (!store.videosConfigured()) return false;
        const details = store.videoDetails();
        return store.candidates().some(c => c.youtubeVideoId !== null && !details.has(c.id));
      }

      function retryWanted(): boolean {
        return videosRead && videoRetriesLeft > 0 && videosMissing();
      }

      /** Recopie dans l'état ce que les variables locales savent (lecture en cours, relecture à venir) : l'écran dit « chargement » tant que c'est vrai. */
      function syncVideosPending(): void {
        const pending = videosInflight || retryWanted();
        if (pending !== store.videosPending()) patchState(store, { videosPending: pending });
      }

      return {
        /** Remet le budget de relectures (à l'ouverture de l'écran). */
        resetVideoRetries(): void {
          videoRetriesLeft = CANDIDATES_VIDEOS_GRACE_POLLS;
        },

        /** Les vidéos sont à relire au prochain sondage de la liste (il reste du budget et un détail manque). */
        videosComing: (): boolean => retryWanted(),

        /** Appelé après chaque lecture de la liste : une relecture des vidéos est due, et un essai du budget est dépensé. */
        startDueRetry(): boolean {
          if (videosInflight || !retryWanted()) return false;
          videoRetriesLeft--;
          return true;
        },

        /** La liste vient de changer : l'état « en attente » suit (un détail peut manquer, ou ne plus manquer). */
        syncVideosPending,

        /**
         * Lit les vidéos ; un échec ne vide ni la liste ni les valeurs déjà lues, il se dit par `videosUnavailable`. Rend vrai quand la lecture vient d'échouer (liste au calme :
         * sans nouveau sondage, aucune relecture ne partirait).
         */
        async readVideos(): Promise<boolean> {
          const mine = ++latestVideos;
          videosInflight = true;
          syncVideosPending();
          try {
            const videos = await api.listVideos();
            if (mine !== latestVideos) return false;
            patchState(store, {
              videoDetails: new Map(videos.items.map(item => [item.candidateId, item.video])),
              videosConfigured: videos.configured,
              videosUnavailable: videos.unavailable,
            });
            videosFailed = false;
          } catch {
            // Une lecture qui échoue ne rend rien : `videosConfigured` garde sa valeur (faux à la première lecture, YouTube caché jusqu'à une lecture réussie).
            if (mine === latestVideos) {
              videosFailed = true;
              patchState(store, { videosUnavailable: true });
            }
          } finally {
            if (mine === latestVideos) {
              videosInflight = false;
              videosRead = true;
              syncVideosPending();
            }
          }
          return mine === latestVideos && videosFailed;
        },
      };
    }),
  );
}

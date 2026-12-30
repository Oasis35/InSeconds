import { DestroyRef, Injector, computed, effect, inject, untracked } from '@angular/core';
import { patchState, signalStore, signalStoreFeature, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import {
  RetryVerdict, RoundAnswer, RoundConfig, RoundSubmission, TrackRound, askSkip, beginListening,
  cancelConfirm, confirmPending, createRound, keepFound, keptStakeOf, listenMore, maxStep, nextStep, onAudio, previewWithdrawn, replacePreviewUrl, retryOffered, retryPlayback, retrySubmission, reveal,
  showsInput, skipUnplayable, stakeOf, submissionFailed, submitAnswer, timeUp,
} from '../domain/track-round';
import { ErrorReportingService } from '../../core/errors/error-reporting.service';
import { isSignatureExpired, isSignatureExpiring } from '../domain/preview-signature';
import { Waveform, bassAt, waveformFromBlob } from '../domain/waveform';
import { isSavingData } from '../../core/network/save-data';
import { AudioPort } from './audio.port';
import { WaveformPort } from './waveform.port';

/** Renouvellements automatiques d'une adresse après un échec de lecture : un seul pour une cause inconnue (jamais de boucle, piège 33), plusieurs quand l'adresse était expirée. */
const MAX_AUTO_RETRIES = 1;
const MAX_AUTO_RETRIES_EXPIRED = 3;

/** Début du message remonté (en Warning) quand la forme n'est pas venue de l'API et que le navigateur la calcule : c'est lui qu'on cherche dans Grafana. */
export const WAVEFORM_FALLBACK_MESSAGE = 'WaveformFallback';

interface TrackRoundState {
  round: TrackRound | null;
  /** La forme de l'extrait en cours, une fois calculée ; `null` avant, et si le calcul échoue. */
  waveform: Waveform | null;
}

/**
 * La manche d'un morceau, à composer dans le store d'un mode, ou à fournir tel quel (`TrackRoundStore`) à côté de lui, ce que `TrackRoundComponent` injecte : l'état est
 * celui de la machine à états de `domain/`, les méthodes en sont les transitions, et le store
 * donne ses ordres au lecteur (`AudioPort`). Il ne connaît ni le mode, ni le réseau :
 * - le mode appelle `start(...)` avec ses paliers ;
 * - quand le joueur répond, `submit()` rend ce qu'il faut envoyer (`RoundSubmission`) ; le mode
 *   l'envoie puis appelle `reveal()` ou `submissionFailed()`.
 */
export function withTrackRound() {
  return signalStoreFeature(
    withState<TrackRoundState>({ round: null, waveform: null }),
    withComputed(({ round, waveform }, audio = inject(AudioPort)) => ({
      trackId: computed(() => round()?.trackId ?? null),
      /** L'identité du morceau en cours (un morceau remplacé à la même place en change) ; `null` sans manche. */
      trackKey: computed(() => round()?.trackKey ?? null),
      phase: computed(() => round()?.phase ?? null),
      chosenSeconds: computed(() => round()?.chosenSeconds ?? 0),
      steps: computed(() => round()?.steps ?? []),
      maxStep: computed(() => { const r = round(); return r ? maxStep(r) : 0; }),
      nextStep: computed(() => { const r = round(); return r ? nextStep(r) : null; }),
      wasExtended: computed(() => round()?.extended ?? false),
      showsInput: computed(() => { const r = round(); return r ? showsInput(r) : false; }),
      /** Les points en jeu (barème du palier) ; `null` si le mode n'a pas de barème. */
      stake: computed(() => { const r = round(); return r ? stakeOf(r) : null; }),
      /** Les points de « Garder ma réponse » ; `null` quand ce n'est pas offert. */
      keptStake: computed(() => { const r = round(); return r ? keptStakeOf(r) : null; }),
      /** La seconde tentative est en cours (une réponse a été refusée sans être comptée). */
      isRetry: computed(() => (round()?.failedAttempts ?? 0) > 0),
      /** Ce que la tentative ratée avait de juste (artiste, titre) ; `null` à la première tentative et à la reprise d'une partie. */
      retryVerdict: computed(() => round()?.lastVerdict ?? null),
      /** Un compteur : il monte à chaque seconde tentative offerte, c'est lui qui fait trembler le champ. */
      retryOffers: computed(() => round()?.retryOffers ?? 0),
      pendingConfirm: computed(() => round()?.confirm ?? null),
      submission: computed(() => round()?.submission ?? null),
      /** La position de lecture, en secondes (pour la waveform). */
      position: computed(() => audio.position()),
      /** L'énergie des basses à la position de lecture, de 0 à 1 : elle fait bouger le bouton, puis la pochette. 0 à l'arrêt. */
      bass: computed(() => {
        const envelope = waveform()?.envelope;
        return envelope && audio.state() === 'playing' ? bassAt(envelope, audio.position()) : 0;
      }),
    })),
    withMethods((store, audio = inject(AudioPort), waveforms = inject(WaveformPort), injector = inject(Injector)) => {
      /** L'extrait suivant, chargé en arrière-plan : le seul autre son gardé en mémoire. */
      let nextPreviewUrl: string | null = null;
      /** Le morceau dont la forme est demandée (une seule demande par morceau). */
      let waveformTrackKey: string | null = null;
      let waveformInBrowser = false;
      /** Le mode qui sait redemander une adresse d'extrait (signature expirée), pour « Réessayer ». */
      let refreshPreviewUrl: RoundConfig['refreshPreviewUrl'];
      /** Combien de relances automatiques après un échec de lecture ce morceau a déjà eues. */
      let autoRetries = 0;

      const set = (round: TrackRound | null) => patchState(store, { round });
      /** Applique une transition ; rend la manche avant et après si elle a changé. */
      const apply = (transition: (round: TrackRound) => TrackRound): { before: TrackRound; after: TrackRound } | null => {
        const before = store.round();
        if (!before) return null;
        const after = transition(before);
        if (after === before) return null;
        set(after);
        return { before, after };
      };
      const launch = (round: TrackRound) => {
        audio.load(round.previewUrl!, nextPreviewUrl);
        audio.playUntil(round.chosenSeconds);
      };
      /**
       * Redemande une adresse au mode puis lance l'extrait : après un échec de lecture, ou avant de lancer un morceau dont l'adresse expire
       * bientôt (le joueur ne voit rien dans les deux cas). Sans redemande possible, l'adresse en cours est lancée telle quelle.
       */
      const renewAndLaunch = (round: TrackRound) => {
        const refresh = refreshPreviewUrl;
        if (!refresh) {
          launch(round);
          return;
        }
        const trackKey = round.trackKey;
        // `undefined` : la redemande a échoué, l'adresse est gardée ; `null` : plus d'extrait du tout.
        void refresh().catch(() => undefined).then(url => {
          const current = store.round();
          // le joueur est passé à autre chose entre-temps (passé le morceau, morceau suivant ou remplacé)
          if (current?.trackKey !== trackKey || current.phase !== 'loading') return;
          if (url === null) {
            audio.stop();
            set(previewWithdrawn(current));
            return;
          }
          const fresh = url ? replacePreviewUrl(current, url) : current;
          set(fresh);
          launch(fresh);
        });
      };
      /** Lance la lecture d'un morceau qui démarre ; une adresse qui expire dans la minute et demie est d'abord renouvelée (piège 14). */
      const launchFresh = (round: TrackRound) => {
        if (refreshPreviewUrl && round.previewUrl && isSignatureExpiring(round.previewUrl)) renewAndLaunch(round);
        else launch(round);
      };
      /** Recharge l'extrait après un échec de lecture, depuis une adresse fraîche si le mode sait la redemander. */
      const reload = () => {
        const changed = apply(retryPlayback);
        if (changed) renewAndLaunch(changed.after);
      };
      /** La réponse part : on rend ce que le mode doit envoyer. */
      const submissionOf = (changed: { after: TrackRound } | null): RoundSubmission | null =>
        changed?.after.phase === 'submitting' ? changed.after.submission : null;

      return {
        /** Démarre la manche d'un morceau ; l'écoute commence toute seule, au premier palier permis. */
        start(config: RoundConfig, nextUrl: string | null = null): void {
          audio.stop();
          nextPreviewUrl = nextUrl;
          refreshPreviewUrl = config.refreshPreviewUrl;
          waveformInBrowser = config.waveformInBrowser === true;
          autoRetries = 0;
          const created = createRound(config);
          const started = beginListening(created);
          // La forme vient de l'API quand elle est prête : dessinée dès la première image, rien à télécharger ni à calculer.
          const fromApi = waveformFromBlob(config.waveform, maxStep(created));
          waveformTrackKey = fromApi ? created.trackKey : null;
          patchState(store, { waveform: fromApi });
          set(started);
          if (started !== created) launchFresh(started);
        },

        /** La page va peut-être se fermer : le son se coupe tout de suite, le palier reste rejouable par ↺ (#980). */
        pauseAudio(): void {
          audio.pause();
        },

        /**
         * Déverrouille le son : le mode l'appelle dans le gestionnaire du clic qui lancera la manche,
         * avant ses appels réseau (sur iPhone, un son lancé hors du geste reste muet).
         */
        unlockAudio(): void {
          audio.unlock();
        },

        /** « Écouter plus » : le palier suivant, pendant le chargement ou l'écoute comme après. */
        listenMore(): void {
          const changed = apply(listenMore);
          if (!changed) return;
          audio.playUntil(changed.after.chosenSeconds);
          // Un lecteur qui ne change pas d'état (extrait déjà joué jusqu'au bout : il reste `finished`)
          // ne réveille pas l'effet : la manche se recale sur lui, sinon elle resterait « en lecture ».
          apply(round => onAudio(round, audio.state()));
        },

        /** ↺ : rejoue le palier en cours depuis le début, sans toucher à `wasExtended` (piège 40). */
        replay(): void {
          const round = store.round();
          if (round && (round.phase === 'playing' || round.phase === 'listened')) audio.replay(round.chosenSeconds);
        },

        /**
         * « Réessayer » après un échec de lecture : recharge l'extrait et repart au palier choisi. Si
         * le mode sait redemander l'adresse (`refreshPreviewUrl`), l'extrait est rechargé depuis une
         * adresse fraîche (piège 14) ; sinon depuis la même. Le son est d'abord déverrouillé, dans le
         * clic : la relance part après l'appel réseau, hors du geste (iPhone, #313).
         */
        retryPlayback(): void {
          if (store.round()?.phase !== 'audio-error') return;
          audio.unlock();
          reload();
        },

        /**
         * Échec de lecture d'un morceau : si le mode sait redemander l'adresse, la manche la redemande
         * d'elle-même et relance, sans rien montrer. Deezer signe ses adresses pour 15 min (piège 14) :
         * un joueur qui a pris son temps tombe sur une adresse expirée. Une seule relance quand la cause
         * est inconnue, un second échec affiche « Réessayer » (jamais de boucle, piège 33) ; plusieurs
         * quand l'adresse qui a échoué était périmée, la cause est connue et une adresse neuve ne l'est
         * pas (au plus trois). Appelé par le lecteur (`withHooks`), pas par la page.
         */
        recoverFromAudioError(): void {
          const round = store.round();
          if (!refreshPreviewUrl || round?.phase !== 'audio-error') return;
          const limit = round.previewUrl && isSignatureExpired(round.previewUrl) ? MAX_AUTO_RETRIES_EXPIRED : MAX_AUTO_RETRIES;
          if (autoRetries >= limit) return;
          autoRetries++;
          reload();
        },

        askSkip: (): void => {
          apply(askSkip);
        },
        cancelConfirm: (): void => {
          apply(cancelConfirm);
        },

        /** Valide la saisie ; une saisie vide demande confirmation (`pendingConfirm`) et ne rend rien. */
        submit: (answer: RoundAnswer): RoundSubmission | null => submissionOf(apply(round => submitAnswer(round, answer))),

        /** « Garder ma réponse » : envoie ce que la tentative ratée avait trouvé, sans retenter. */
        keepFound: (): RoundSubmission | null => submissionOf(apply(keepFound)),

        /** Confirme « Passer » ou la réponse vide. */
        confirm: (answer: RoundAnswer): RoundSubmission | null => submissionOf(apply(round => confirmPending(round, answer))),

        /** Passe un morceau sans extrait ou dont la lecture a échoué, sans confirmation. */
        skipUnplayable: (): RoundSubmission | null => submissionOf(apply(skipUnplayable)),

        /** Le temps du mode est écoulé : la saisie part telle quelle, sans confirmation (rien une fois la réponse envoyée). */
        timeUp: (answer: RoundAnswer): RoundSubmission | null => submissionOf(apply(round => timeUp(round, answer))),

        submissionFailed: (): void => {
          apply(submissionFailed);
        },

        /** « Réessayer » après un échec d'envoi : la même réponse repart. */
        retrySubmission: (): RoundSubmission | null => submissionOf(apply(retrySubmission)),

        /** Le serveur offre une seconde tentative : la saisie revient, au même palier, avec ce qui était juste (jamais la réponse). */
        retryOffered: (verdict: RetryVerdict): void => {
          apply(round => retryOffered(round, audio.state(), verdict));
        },

        /** Le serveur a répondu : la réponse est révélée, et l'extrait se rejoue en entier. */
        reveal(): void {
          const round = apply(reveal)?.after;
          if (round?.previewUrl && round.chosenSeconds > 0 && audio.state() !== 'error') audio.playFull();
        },

        /** Fin de la manche : coupe le son et oublie le morceau. */
        reset(): void {
          audio.stop();
          nextPreviewUrl = null;
          waveformTrackKey = null;
          patchState(store, { waveform: null });
          set(null);
        },

        /**
         * Repli : calcule la forme de l'extrait en cours dans le navigateur, une fois par morceau, quand le son démarre (la lecture ne
         * l'attend jamais), seulement si l'API ne l'a pas donnée. Rien en mode économie de données (l'extrait serait téléchargé deux
         * fois). Chaque repli est remonté en Warning, une fois par morceau et par page. Un échec se retente à la lecture suivante.
         * Appelé par le lecteur (`withHooks`), pas par la page.
         */
        loadWaveform(): void {
          const round = store.round();
          if (!round?.previewUrl || waveformTrackKey === round.trackKey || isSavingData()) return;
          const trackId = round.trackId;
          const trackKey = round.trackKey;
          waveformTrackKey = trackKey;
          if (!waveformInBrowser) {
            injector.get(ErrorReportingService).report({
              source: 'js',
              level: 'warning',
              message: `${WAVEFORM_FALLBACK_MESSAGE}: morceau ${trackId}, forme absente de la réponse de l'API, calculée dans le navigateur`,
            });
          }
          void waveforms.load(round.previewUrl, maxStep(round)).then(waveform => {
            // le joueur est passé au morceau suivant entre-temps (ou le morceau a été remplacé)
            if (store.round()?.trackKey !== trackKey) return;
            if (waveform) patchState(store, { waveform });
            else waveformTrackKey = null;
          });
        },
      };
    }),
    withHooks({
      onInit(store) {
        const audio = inject(AudioPort);
        // La touche lecture / pause du clavier ou d'un casque fait comme le bouton ↺ (#519) : rejoue le palier en cours,
        // jamais au-delà ; sans effet hors de l'écoute (réponse envoyée, révélation).
        const releasePlayPauseKey = audio.onPlayPauseKey(() => store.replay());
        // Le store disparu, plus personne n'écoute : le son s'arrête, la touche revient au navigateur. La manche est oubliée
        // aussi (`reset`) : une adresse d'extrait renouvelée trop tard relançait sinon le son hors de la manche (issue 981).
        inject(DestroyRef).onDestroy(() => {
          releasePlayPauseKey();
          store.reset();
        });
        // Le lecteur parle, la manche suit (chargement, lecture, palier joué, erreur). Un premier
        // échec de lecture relance une fois depuis une adresse fraîche (piège 14).
        effect(() => {
          const state = audio.state();
          untracked(() => {
            const round = store.round();
            if (!round) return;
            const next = onAudio(round, state);
            patchState(store, { round: next });
            if (next.phase === 'audio-error' && round.phase !== 'audio-error') store.recoverFromAudioError();
            if (state === 'playing') store.loadWaveform();
          });
        });
      },
    }),
  );
}

/** Le store de la manche, pour une page qui n'en a pas besoin d'autre (un mode compose `withTrackRound()` lui-même). */
export const TrackRoundStore = signalStore(withTrackRound());

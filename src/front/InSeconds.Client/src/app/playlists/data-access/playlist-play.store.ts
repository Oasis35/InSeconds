import { computed, effect, inject, untracked } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { SessionLoader } from '../../account/data-access/session-loader';
import { SoundService } from '../../core/sound/sound.service';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { HintError, RoundHint, firstHintSeconds, hintLevelAt } from '../../gameplay/domain/hint';
import { scoreBreakdown } from '../../gameplay/domain/score-breakdown';
import { stakeAt } from '../../gameplay/domain/stake';
import { RoundConfig, RoundSubmission } from '../../gameplay/domain/track-round';
import { PlayAnswer, PlayChallenge, PlayTrackSlot, ResumedPlayTrack, StartedPlay, answerSound, toRoundResult, totalOf } from '../domain/play';
import { PlaylistPlayApi } from './playlist-play.api';

/**
 * Où en est la page : `loading` (le défi se lit), `arrival` (le défi est lu, « Jouer »), `starting` (la partie se crée ou se reprend), `playing`
 * (une manche est en cours), `ended` (tous les morceaux sont répondus), `not_found` (lien erroné ou défi supprimé), `error` (le défi n'a pas pu être lu).
 */
export type PlayPhase = 'loading' | 'arrival' | 'starting' | 'playing' | 'ended' | 'not_found' | 'error';

/** Pourquoi « Jouer » n'a rien lancé (dit sous le bouton) ; `null` sinon. */
export type StartFailure = 'deezer_unavailable' | 'too_many_requests' | 'error';

interface PlayState {
  phase: PlayPhase;
  challenge: PlayChallenge | null;
  startFailure: StartFailure | null;
  sessionId: number;
  tracks: readonly PlayTrackSlot[];
  /** Les morceaux répondus de la partie (ceux de la reprise compris). */
  results: readonly PlayAnswer[];
  /** Position du morceau en cours (1 pour le premier) ; 0 tant qu'aucune partie n'est lancée. */
  position: number;
  /** Les indices qu'il reste pour tout le défi (le serveur tient le compte, jamais le client). */
  hintsRemaining: number;
  /** L'indice pris sur le morceau en cours, rendu par le serveur ; `null` tant que le joueur n'en a pas pris sur ce morceau. */
  hint: RoundHint | null;
  hintLoading: boolean;
  hintError: HintError | null;
}

const initialState: PlayState = {
  phase: 'loading', challenge: null, startFailure: null, sessionId: 0, tracks: [], results: [], position: 0, hintsRemaining: 0, hint: null,
  hintLoading: false, hintError: null,
};

/**
 * La partie d'un défi sur playlist, sur `/p/<code>` : la lecture du défi, la création (ou la reprise) de la partie, le morceau en cours, les
 * réponses, la fin. Même manche, mêmes règles et mêmes contrôles que le défi du jour (le serveur applique les mêmes `IRoundRules`), sans abandon, sans
 * série ni classement. À fournir à la page (avec `TrackRoundStore`, qu'il pilote) ; la route fournit le lecteur (`provideGameplay()`).
 *
 * **Le son ne démarre que sur un clic** : « Jouer » déverrouille l'élément audio avant de créer la partie, `nextTrack()` déverrouille dans le sien.
 */
export const PlaylistPlayStore = signalStore(
  withState<PlayState>(initialState),
  withComputed((store, round = inject(TrackRoundStore)) => {
    const answered = () => store.results().find(r => r.position === store.position());
    const trackCount = computed(() => store.challenge()?.trackCount ?? store.tracks().length);
    return {
      trackCount,
      totalScore: computed(() => totalOf(store.results())),
      currentIndex: computed(() => Math.max(0, store.position() - 1)),
      isLastTrack: computed(() => trackCount() > 0 && store.position() === trackCount()),
      isPlaying: computed(() => store.phase() === 'playing'),
      hintsPerChallenge: computed(() => store.challenge()?.settings.hintsPerChallenge ?? 0),
      /** Le premier seuil d'écoute (« Indice dès 1 s »). */
      firstHintSeconds: computed(() => firstHintSeconds(store.challenge()?.settings.hintUnlockSeconds ?? [])),
      /** Le niveau d'indice que l'écoute choisie ouvre (0 : pas encore) : il nomme le bouton, le serveur tranche. */
      hintLevelOffered: computed(() => hintLevelAt(store.challenge()?.settings.hintUnlockSeconds ?? [], round.chosenSeconds())),
      /** Ce que la carte de révélation montre du morceau en cours, une fois la réponse du serveur reçue. */
      roundResult: computed(() => {
        const current = answered();
        return current ? toRoundResult(current) : null;
      }),
      roundScore: computed(() => answered()?.score ?? 0),
      /** D'où viennent les points du morceau en cours (palier, moitié, seconde tentative) ; `null` quand rien n'est trouvé. */
      roundBreakdown: computed(() => {
        const settings = store.challenge()?.settings;
        const current = answered();
        return settings && current ? scoreBreakdown(settings, current) : null;
      }),
      roundDeezerTrackId: computed(() => answered()?.deezerTrackId ?? null),
    };
  }),
  withMethods((store, api = inject(PlaylistPlayApi), round = inject(TrackRoundStore), sessionLoader = inject(SessionLoader), sounds = inject(SoundService)) => {
    // L'écoute part au serveur dans l'ordre, un morceau à la fois : la dernière demande gagne côté serveur (le plancher ne descend jamais).
    let listeningQueue: Promise<void> = Promise.resolve();
    const sentListening = new Map<number, number>();
    /** La page est détruite : plus rien ne doit démarrer ni sonner. */
    let disposed = false;

    /** Redemande l'extrait d'un morceau à une adresse fraîche (la signature Deezer expire, piège 14) : la reprise de la partie en donne de neuves. */
    const refreshPreview = async (position: number): Promise<string | null> => {
      const code = store.challenge()?.code;
      if (!code) throw new Error('playlists.refresh_preview: pas de défi');
      const outcome = await api.start(code);
      if (outcome.kind !== 'ok') throw new Error(`playlists.refresh_preview: ${outcome.kind}`);
      patchState(store, { tracks: outcome.play.tracks });
      return outcome.play.tracks.find(t => t.position === position)?.previewUrl || null;
    };

    const configOf = (position: number, challenge: PlayChallenge, resumed: ResumedPlayTrack | null): RoundConfig => ({
      trackId: position,
      previewUrl: store.tracks().find(t => t.position === position)?.previewUrl || null,
      // Les extraits viennent de playlists Deezer, hors catalogue : aucune forme d'onde côté serveur, le navigateur la calcule.
      waveformInBrowser: true,
      listen: { steps: challenge.settings.allowedDurationsSeconds, extendable: true, stake: (seconds, isRetry) => stakeAt(challenge.settings, seconds, isRetry) },
      // Reprise : le plancher d'écoute du morceau en cours.
      listenedFloor: resumed && resumed.listenedSeconds > 0 ? resumed.listenedSeconds : null,
      failedAttempts: resumed?.failedAttempts ?? 0,
      retryVerdict: resumed && resumed.failedAttempts > 0 ? { artistFound: resumed.artistFound, titleFound: resumed.titleFound } : null,
      refreshPreviewUrl: () => refreshPreview(position),
    });

    /** Lance la manche d'un morceau. Appelé après un clic du joueur, jamais autrement. */
    const startTrack = (position: number, resumed: ResumedPlayTrack | null) => {
      const challenge = store.challenge();
      if (!challenge) return;
      sentListening.delete(position);
      const next = store.tracks().find(t => t.position === position + 1)?.previewUrl || null;
      patchState(store, { position, hint: resumed?.hint ?? null, hintError: null });
      round.start(configOf(position, challenge, resumed), next);
    };

    const applyPlay = (play: StartedPlay) => {
      patchState(store, { sessionId: play.sessionId, tracks: play.tracks, results: play.answers, hintsRemaining: play.hintsRemaining });
      if (play.isCompleted) {
        // Une partie déjà finie : pas de manche, la fin se lit avec ses réponses.
        round.reset();
        patchState(store, { phase: 'ended', position: store.trackCount() });
        return;
      }
      patchState(store, { phase: 'playing' });
      startTrack(play.nextPosition, play.currentTrack?.position === play.nextPosition ? play.currentTrack : null);
    };

    const reportListening = (position: number, seconds: number) => {
      const sessionId = store.sessionId();
      sentListening.set(position, seconds);
      listeningQueue = listeningQueue
        .then(() => api.updateListening(sessionId, position, seconds))
        .catch(() => {
          // Pas partie : on la renverra au prochain changement de palier.
          if (sentListening.get(position) === seconds) sentListening.delete(position);
        });
    };

    return {
      /** Appelé à la destruction de la page : un `begin()` en vol s'arrête avant de lancer un morceau. */
      dispose(): void {
        disposed = true;
      },

      /** Arrivée sur le lien : lit le défi (sans cookie, sans rien écrire). */
      async load(code: string): Promise<void> {
        patchState(store, { phase: 'loading' });
        const outcome = await api.view(code);
        if (disposed) return;
        if (outcome.kind === 'ok') patchState(store, { challenge: outcome.challenge, phase: 'arrival', startFailure: null });
        else patchState(store, { phase: outcome.kind === 'not_found' ? 'not_found' : 'error' });
      },

      /**
       * « Jouer » : crée (ou reprend) la partie, puis lance le premier morceau (ou rend la fin d'une partie finie). Un refus se dit sous le
       * bouton, la page reste sur l'arrivée.
       */
      async begin(): Promise<void> {
        const challenge = store.challenge();
        if (!challenge || store.phase() === 'starting') return;
        // Dans le geste du clic, avant tout `await` : sur iPhone, le son ne sort ensuite qu'à ce prix.
        round.unlockAudio();
        sounds.unlock();
        patchState(store, { phase: 'starting', startFailure: null });
        await sessionLoader.ensureGuest();
        const outcome = await api.start(challenge.code);
        if (disposed) return;
        switch (outcome.kind) {
          case 'ok':
            applyPlay(outcome.play);
            return;
          case 'not_found':
            patchState(store, { phase: 'not_found' });
            return;
          default:
            patchState(store, { phase: 'arrival', startFailure: outcome.kind });
        }
      },

      /**
       * La manche rend la réponse à envoyer : le serveur la corrige, puis la manche la révèle. Sur un échec définitif (l'adaptateur a déjà
       * réessayé), rien n'est enregistré et le joueur reste sur le morceau avec « Réessayer » (piège 32).
       */
      async submit(submission: RoundSubmission): Promise<void> {
        try {
          const outcome = await api.submitAnswer(store.sessionId(), submission);
          // Une seconde tentative : rien n'est compté ni révélé, la manche rend la saisie avec ce qui était juste (piège 51).
          if (outcome.kind === 'retry') {
            round.retryOffered({ artistFound: outcome.artistFound, titleFound: outcome.titleFound });
            sounds.play(answerSound(outcome.artistFound, outcome.titleFound));
            return;
          }
          const answered = outcome.answered;
          patchState(store, { results: [...store.results().filter(r => r.position !== answered.position), answered] });
          round.reveal();
          sounds.play(answerSound(answered.artistCorrect, answered.titleCorrect));
        } catch {
          round.submissionFailed();
        }
      },

      /** « Morceau suivant » (un clic) : le morceau suivant, ou la fin de partie après le dernier. */
      nextTrack(): void {
        round.unlockAudio();
        sounds.unlock();
        if (!store.isLastTrack()) {
          startTrack(store.position() + 1, null);
          return;
        }
        round.reset();
        patchState(store, { phase: 'ended' });
        sounds.play('finish');
      },

      /** Prend l'indice du morceau en cours (le serveur choisit le niveau d'après l'écoute qu'il a vue, piège 35). */
      async takeHint(): Promise<void> {
        if (store.phase() !== 'playing' || store.hint() !== null || store.hintLoading()) return;
        const position = store.position();
        patchState(store, { hintLoading: true, hintError: null });
        try {
          await listeningQueue;
          const outcome = await api.requestHint(store.sessionId(), position);
          // Le joueur a changé de morceau pendant la demande : l'indice n'est plus pour cet écran.
          if (store.position() !== position) return;
          if (outcome.kind === 'ok') patchState(store, { hint: outcome.hint, hintsRemaining: outcome.hintsRemaining });
          else if (outcome.kind === 'limit') patchState(store, { hintsRemaining: 0 });
          else patchState(store, { hintError: outcome.kind });
        } finally {
          patchState(store, { hintLoading: false });
        }
      },

      /** Suit le palier choisi de la manche (appelé par le hook ci-dessous, jamais par un composant). */
      syncListening(position: number, seconds: number): void {
        if (store.phase() !== 'playing' || store.sessionId() === 0 || position < 1 || seconds <= (sentListening.get(position) ?? 0)) return;
        reportListening(position, seconds);
      },
    };
  }),
  withHooks({
    onInit(store) {
      const round = inject(TrackRoundStore);
      // Chaque palier choisi part au serveur ; l'effet ne fait que suivre la manche, il ne lance jamais de son.
      effect(() => {
        const position = round.trackId();
        const seconds = round.chosenSeconds();
        untracked(() => {
          if (position !== null) store.syncListening(position, seconds);
        });
      });
    },
  }),
);

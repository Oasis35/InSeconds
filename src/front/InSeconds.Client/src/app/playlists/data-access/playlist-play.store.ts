import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { SessionLoader } from '../../account/data-access/session-loader';
import { SoundService } from '../../core/sound/sound.service';
import { applyAnswerOutcome } from '../../gameplay/data-access/round-answer';
import { createRoundSync, followChosenListening } from '../../gameplay/data-access/round-listening';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { HintError, RoundHint, firstHintSeconds, hintLevelAt } from '../../gameplay/domain/hint';
import { maxDayScore, scoreVerdict } from '../../gameplay/domain/verdict';
import { scoreBreakdown } from '../../gameplay/domain/score-breakdown';
import { roundConfigOf } from '../../gameplay/domain/round-config';
import { RoundConfig, RoundSubmission } from '../../gameplay/domain/track-round';
import { CreatorGroup, LinkStanding, PlayAnswer, PlayChallenge, PlayTrackSlot, PlaylistProgress, ResumedPlayTrack, StartedPlay, fastestFind, toRoundResult, toShareTracks, totalOf } from '../domain/play';
import { PlaylistPlayApi } from './playlist-play.api';
import { PlaylistsApi, launchMessageKey } from './playlists.api';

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
  /** Le joueur est le créateur du défi (« Tirer 5 autres » lui est ouvert) ; connu une fois la partie créée ou reprise. */
  canRedraw: boolean;
  /** Où en est le créateur sur la playlist (morceaux vus, meilleur score avant cette partie) ; `null` pour un ami. */
  progress: PlaylistProgress | null;
  /** La place de la partie terminée parmi celles du lien, `null` tant qu'elle n'est pas terminée. */
  standing: LinkStanding | null;
  /** La partie vient de se finir dans cette page (et non rouverte déjà finie) : la fin joue son entrée animée. */
  justFinished: boolean;
  /** Les groupes du créateur, lus en fin de partie pour « Défier un groupe » (vide tant que non lus ou sans groupe). */
  groups: readonly CreatorGroup[];
  groupsFor: string | null;
  /** Où en est « Défier » : en cours, groupe déjà occupé, échec. Le succès se lit dans `groups` (`proposed`). */
  groupSend: 'idle' | 'sending' | 'busy' | 'failed';
  /** Un nouveau tirage se prépare (la lecture de la playlist, puis le premier morceau). */
  redrawing: boolean;
  /** Le refus du dernier « Tirer 5 autres » (clé de traduction) ; `null` sans refus. */
  redrawError: string | null;
  /** La playlist repart en préparation : son prochain défi apparaîtra dans « Tes playlists ». */
  redrawQueued: boolean;
  /** Le code du défi tiré par « Tirer 5 autres » : la page y remplace l'adresse sans recharger le défi. */
  drawnCode: string | null;
}

const initialState: PlayState = {
  phase: 'loading', challenge: null, startFailure: null, sessionId: 0, tracks: [], results: [], position: 0, hintsRemaining: 0, hint: null,
  hintLoading: false, hintError: null, canRedraw: false, progress: null, standing: null, justFinished: false, groups: [], groupsFor: null, groupSend: 'idle', redrawing: false, redrawError: null, redrawQueued: false, drawnCode: null,
};

/**
 * La partie d'un défi sur playlist, sur `/p/<code>` : la lecture du défi, la création (ou la reprise) de la partie, le morceau en cours, les
 * réponses, la fin, l'abandon. Même manche, mêmes règles et mêmes contrôles que le défi du jour (le serveur applique les mêmes `IRoundRules`), sans
 * série ni classement. À fournir à la page (avec `TrackRoundStore`, qu'il pilote) ; la route fournit le lecteur (`provideGameplay()`).
 *
 * **Le son ne démarre que sur un clic** : « Jouer » déverrouille l'élément audio avant de créer la partie, `nextTrack()` déverrouille dans le sien.
 */
export const PlaylistPlayStore = signalStore(
  withState<PlayState>(initialState),
  withComputed((store, round = inject(TrackRoundStore)) => {
    const answered = () => store.results().find(r => r.position === store.position());
    const trackCount = computed(() => store.challenge()?.trackCount ?? store.tracks().length);
    const maxScore = computed(() => maxDayScore(trackCount(), store.challenge()?.settings.durationScores));
    return {
      trackCount,
      totalScore: computed(() => totalOf(store.results())),
      /** Les réponses dans l'ordre de la partie (la reprise les rend dans l'ordre du serveur, mais un tirage ne doit jamais en dépendre). */
      answers: computed(() => [...store.results()].sort((a, b) => a.position - b.position)),
      shareTracks: computed(() => toShareTracks(store.results())),
      fastestFind: computed(() => fastestFind(store.results())),
      /** Le maximum du défi (tous les morceaux trouvés au premier palier) et le mot du résultat, comme la carte du jour. */
      maxScore,
      verdict: computed(() => scoreVerdict(totalOf(store.results()), maxScore())),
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
  withMethods((store, api = inject(PlaylistPlayApi), playlists = inject(PlaylistsApi), round = inject(TrackRoundStore), sessionLoader = inject(SessionLoader), sounds = inject(SoundService)) => {
    // L'écoute et les indices se suivent au serveur dans l'ordre : le serveur garde le maximum vu (piège 35).
    const sync = createRoundSync({
      mode: 'playlists',
      isPlaying: () => store.phase() === 'playing', sessionId: () => store.sessionId(), position: () => store.position(), hasHint: () => store.hint() !== null,
      hintLoading: () => store.hintLoading(), sendListening: (position, seconds) => api.updateListening(store.sessionId(), position, seconds),
      requestHint: position => api.requestHint(store.sessionId(), position), patch: state => patchState(store, state),
    });
    /** Le code d'un défi déjà tiré dont la lecture a échoué : « Réessayer » le relit au lieu d'en tirer un autre (la limite de défis du créateur ne s'use pas pour rien). */
    let drawnPending: string | null = null;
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

    // Les règles de la manche (paliers, points en jeu, reprise, seconde tentative) sont celles de tous les modes : `roundConfigOf`. Les extraits viennent de
    // playlists Deezer, hors catalogue : aucune forme d'onde côté serveur, le navigateur la calcule.
    const configOf = (position: number, challenge: PlayChallenge, resumed: ResumedPlayTrack | null): RoundConfig =>
      roundConfigOf({
        position,
        previewUrl: store.tracks().find(t => t.position === position)?.previewUrl,
        waveform: { waveformInBrowser: true },
        settings: challenge.settings,
        resumed,
        deviceListenedSeconds: sync.unreceivedSeconds(position),
        refreshPreviewUrl: () => refreshPreview(position),
      });

    /** Lance la manche d'un morceau. Appelé après un clic du joueur, jamais autrement. */
    const startTrack = (position: number, resumed: ResumedPlayTrack | null) => {
      const challenge = store.challenge();
      if (!challenge) return;
      sync.forget(position);
      const next = store.tracks().find(t => t.position === position + 1)?.previewUrl || null;
      patchState(store, { position, hint: resumed?.hint ?? null, hintError: null });
      round.start(configOf(position, challenge, resumed), next);
    };

    const applyPlay = (play: StartedPlay) => {
      patchState(store, { sessionId: play.sessionId, tracks: play.tracks, results: play.answers, hintsRemaining: play.hintsRemaining, canRedraw: play.canRedraw, progress: play.progress, standing: play.standing });
      if (play.isCompleted) {
        // Une partie déjà finie : pas de manche, la fin se lit avec ses réponses.
        round.reset();
        sync.closed();
        patchState(store, { phase: 'ended', position: store.trackCount() });
        return;
      }
      patchState(store, { phase: 'playing' });
      startTrack(play.nextPosition, play.currentTrack?.position === play.nextPosition ? play.currentTrack : null);
    };

    /**
     * La partie vient de se finir : le classement du groupe (pseudos) ne se lit qu'une fois sa propre partie terminée, le serveur le rend donc à la relecture
     * du lien. Un échec ou un défi sans groupe ne change rien : la fin de partie s'affiche sans classement.
     */
    const refreshGroupRanking = async (): Promise<void> => {
      const challenge = store.challenge();
      if (!challenge?.groupChallenge) return;
      const outcome = await api.view(challenge.code);
      if (disposed || outcome.kind !== 'ok' || store.challenge()?.code !== challenge.code) return;
      const current = store.challenge();
      if (current) patchState(store, { challenge: { ...current, groupChallenge: outcome.challenge.groupChallenge } });
    };

    /**
     * « Jouer » : crée (ou reprend) la partie, puis lance le premier morceau (ou rend la fin d'une partie finie). Un refus se dit sous le
     * bouton, la page reste sur l'arrivée.
     */
    const begin = async (): Promise<void> => {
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
    };

    return {
      /** Appelé à la destruction de la page : un `begin()` en vol s'arrête avant de lancer un morceau. */
      dispose(): void {
        disposed = true;
      },

      /** Arrivée sur le lien : lit le défi (sans rien écrire ; le cookie, s'il y en a un, dit au serveur si le joueur est du groupe). */
      async load(code: string): Promise<void> {
        // Un autre défi (un autre lien dans la même page) : rien de la partie précédente ne reste.
        round.reset();
        patchState(store, { ...initialState });
        const outcome = await api.view(code);
        if (disposed) return;
        if (outcome.kind === 'ok') patchState(store, { challenge: outcome.challenge, phase: 'arrival', startFailure: null });
        else patchState(store, { phase: outcome.kind === 'not_found' ? 'not_found' : 'error' });
      },

      begin,

      /**
       * Reprend une partie déjà créée avant l'arrivée sur la page (le ▶ de « Tes playlists » : le défi et la partie sont lus par la route, qui garde
       * l'écran du clic jusque-là) : la manche part sans passer par l'arrivée.
       */
      resume(challenge: PlayChallenge, play: StartedPlay): void {
        round.reset();
        round.unlockAudio();
        sounds.unlock();
        patchState(store, { ...initialState, challenge, startFailure: null });
        applyPlay(play);
      },

      /**
       * La manche rend la réponse à envoyer : le serveur la corrige, puis la manche la révèle. Sur un échec définitif (l'adaptateur a déjà
       * réessayé), rien n'est enregistré et le joueur reste sur le morceau avec « Réessayer » (piège 32).
       */
      async submit(submission: RoundSubmission): Promise<void> {
        try {
          const outcome = await api.submitAnswer(store.sessionId(), submission);
          // La partie a été close (« Abandonner ») pendant l'envoi : plus de manche à révéler.
          if (store.phase() !== 'playing') return;
          sync.answered(submission.trackId, submission.listenedSeconds);
          applyAnswerOutcome({ round, sounds, results: store.results, setResults: results => patchState(store, { results }) }, outcome);
          if (outcome.kind === 'answered' && outcome.standing) patchState(store, { standing: outcome.standing });
        } catch {
          if (store.phase() === 'playing') round.submissionFailed();
        }
      },

      /**
       * « Abandonner » (après la confirmation de la page) : le serveur close la partie, la fin se lit avec les morceaux répondus. `false` : rien n'a
       * changé (refusé ou en échec), le joueur reste sur son morceau.
       */
      async abandon(): Promise<boolean> {
        if (store.phase() !== 'playing') return false;
        const closed = await api.abandon(store.sessionId());
        if (disposed) return false;
        if (!closed) {
          // Refusé : la partie est peut-être déjà close ailleurs (autre onglet). On relit l'état réel du serveur ; sinon la manche continue.
          const challenge = store.challenge();
          const outcome = challenge ? await api.start(challenge.code) : null;
          if (disposed || outcome?.kind !== 'ok' || !outcome.play.isCompleted) return false;
          round.reset();
          sync.closed();
          patchState(store, { results: outcome.play.answers, standing: outcome.play.standing, phase: 'ended', position: store.trackCount() });
          return true;
        }
        round.reset();
        sync.closed();
        patchState(store, { phase: 'ended', position: store.trackCount() });
        return true;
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
        patchState(store, { phase: 'ended', justFinished: true });
        sounds.play('finish');
        void refreshGroupRanking();
      },

      /**
       * « Tirer 5 autres » (le créateur) : un nouveau défi sur la même playlist, puis sa partie lancée tout de suite, sans repasser par l'arrivée. Le
       * son se déverrouille dans le geste du clic, avant tout `await`. Un échec se dit sur place et laisse la fin de la partie telle qu'elle était.
       */
      async redraw(): Promise<void> {
        const challenge = store.challenge();
        if (!challenge || !store.canRedraw() || store.redrawing()) return;
        round.unlockAudio();
        sounds.unlock();
        patchState(store, { redrawing: true, redrawError: null });
        let code = drawnPending;
        let refusal = 'playlists.end.redrawFailed';
        if (code === null) {
          const drawn = await playlists.redraw(challenge.code);
          if (drawn.kind === 'queued') {
            if (!disposed) patchState(store, { redrawing: false, redrawQueued: true });
            return;
          }
          if (drawn.kind === 'ok') code = drawn.challenge.code;
          else if (drawn.kind !== 'error') refusal = launchMessageKey(drawn.kind);
        }
        drawnPending = code;
        const view = code === null ? null : await api.view(code);
        if (disposed) return;
        if (view?.kind !== 'ok') {
          patchState(store, { redrawing: false, redrawError: refusal });
          return;
        }
        drawnPending = null;
        round.reset();
        patchState(store, { ...initialState, challenge: view.challenge, phase: 'arrival', drawnCode: view.challenge.code, canRedraw: true });
        await begin();
      },

      /** Fin de partie du créateur : lit ses groupes (une fois par défi) pour « Défier un groupe ». Un échec laisse le bouton caché. */
      async loadGroups(): Promise<void> {
        const challenge = store.challenge();
        if (!challenge || store.phase() !== 'ended' || !store.canRedraw() || store.groupsFor() === challenge.code) return;
        patchState(store, { groupsFor: challenge.code });
        const groups = await playlists.creatorGroups(challenge.code);
        if (disposed || store.challenge()?.code !== challenge.code || groups === null) return;
        patchState(store, { groups });
      },

      /** « Défier » un groupe du créateur : le serveur ouvre le défi de groupe (un seul actif par groupe). */
      async challengeGroup(groupId: number): Promise<void> {
        const challenge = store.challenge();
        if (!challenge || store.groupSend() === 'sending') return;
        patchState(store, { groupSend: 'sending' });
        const outcome = await playlists.challengeGroup(challenge.code, groupId);
        if (disposed || store.challenge()?.code !== challenge.code) return;
        if (outcome.kind === 'ok') {
          patchState(store, { groupSend: 'idle', groups: store.groups().map(g => (g.groupId === groupId ? { ...g, busy: true, proposed: true } : g)) });
        } else if (outcome.kind === 'group_challenge_active') {
          patchState(store, { groupSend: 'busy', groups: store.groups().map(g => (g.groupId === groupId ? { ...g, busy: true } : g)) });
        } else {
          patchState(store, { groupSend: 'failed' });
        }
      },

      takeHint: sync.takeHint,

      syncListening: sync.syncListening,
    };
  }),
  withHooks({
    onInit(store) {
      const round = inject(TrackRoundStore);
      followChosenListening(round, (position, seconds) => store.syncListening(position, seconds));
    },
  }),
);

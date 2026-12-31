import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { SessionLoader } from '../../account/data-access/session-loader';
import { roundConfigOf } from '../../gameplay/domain/round-config';
import { RoundConfig, RoundSubmission } from '../../gameplay/domain/track-round';
import { applyAnswerOutcome } from '../../gameplay/data-access/round-answer';
import { createRoundSync, followChosenListening } from '../../gameplay/data-access/round-listening';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { AnsweredTrack, DailySettings, ResumedTrack, StartedSession, TrackSlot } from '../domain/daily';
import { toRoundResult } from '../domain/round-result';
import { scoreBreakdown } from '../../gameplay/domain/score-breakdown';
import { RoundHint, HintError, firstHintSeconds, hintLevelAt } from '../../gameplay/domain/hint';
import { DailyApi } from './daily.api';
import { HomeStore } from './home.store';
import { SoundService } from '../../core/sound/sound.service';
import { toAppError } from '../../core/errors/app-error';

/** Où mène la fin d'une étape de la manche : la partie continue ici, ou on rend la main à l'accueil. */
export type RoundExit = 'playing' | 'home';

interface RoundState {
  /** `starting` : la partie se crée (écran de chargement) ; `playing` : une manche est en cours ; `ended` : plus rien à jouer ici. */
  phase: 'starting' | 'playing' | 'ended';
  settings: DailySettings | null;
  sessionId: number;
  tracks: readonly TrackSlot[];
  /** Les morceaux répondus de la partie (ceux de la reprise compris), dans l'ordre. */
  results: readonly AnsweredTrack[];
  /** Position du morceau en cours (1 pour le premier) ; 0 tant qu'aucune partie n'est lancée. */
  position: number;
  abandonLoading: boolean;
  /** Les indices qu'il reste pour tout le défi (le serveur tient le compte, jamais le client). */
  hintsRemaining: number;
  /** L'indice pris sur le morceau en cours, rendu par le serveur ; `null` tant que le joueur n'en a pas pris sur ce morceau. */
  hint: RoundHint | null;
  hintLoading: boolean;
  /** Pourquoi la dernière demande d'indice n'a rien donné (dit sous la rangée d'aide) ; `null` sinon. */
  hintError: HintError | null;
}

/** Les demandes de l'extrait d'un morceau dont l'adresse n'est pas arrivée avec la réponse précédente, et leur écart. */
const PREVIEW_ATTEMPTS = 3;
const PREVIEW_RETRY_DELAY_MS = 500;

const initialState: RoundState = {
  phase: 'starting',
  settings: null,
  sessionId: 0,
  tracks: [],
  results: [],
  position: 0,
  abandonLoading: false,
  hintsRemaining: 0,
  hint: null,
  hintLoading: false,
  hintError: null,
};

/**
 * La partie du jour en cours, sur `/daily` : la création (ou la reprise) de la partie, le morceau en cours, les réponses, la fin.
 * À fournir à la page de la manche (avec `TrackRoundStore`, qu'il pilote) : la route fournit aussi le lecteur (`provideGameplay()`). L'accueil
 * (`HomeStore`) n'en sait rien : la manche lui rend sa fin (`finishGame`, `enterAlreadyPlayed`, `fail`) et il lit le résultat chez lui.
 *
 * **Le son ne démarre que sur un clic** : le clic sur « Commencer » / « Reprendre » de l'accueil déverrouille l'élément audio avant d'ouvrir
 * la manche, `nextTrack()` déverrouille dans le sien ; jamais l'arrivée sur la route, un `effect` ni le retour de l'onglet.
 */
export const DailyRoundStore = signalStore(
  withState<RoundState>(initialState),
  withComputed((store, round = inject(TrackRoundStore)) => {
    const trackCount = computed(() => store.tracks().length);
    return {
      trackCount,
      totalScore: computed(() => store.results().reduce((sum, r) => sum + r.score, 0)),
      currentIndex: computed(() => Math.max(0, store.position() - 1)),
      isLastTrack: computed(() => trackCount() > 0 && store.position() === trackCount()),
      isPlaying: computed(() => store.phase() === 'playing'),
      /** Les indices du défi, tous morceaux confondus (0 : le mode n'en propose pas). */
      hintsPerChallenge: computed(() => store.settings()?.hintsPerChallenge ?? 0),
      /** Le premier seuil d'écoute (« Indice dès 1 s »). */
      firstHintSeconds: computed(() => firstHintSeconds(store.settings()?.hintUnlockSeconds ?? [])),
      /** Le niveau d'indice que l'écoute choisie ouvre (0 : pas encore, avant le premier seuil) : il nomme le bouton, le serveur tranche. */
      hintLevelOffered: computed(() => hintLevelAt(store.settings()?.hintUnlockSeconds ?? [], round.chosenSeconds())),
      /** Ce que la carte de révélation montre du morceau en cours, une fois la réponse du serveur reçue. */
      roundResult: computed(() => {
        const answered = store.results().find(r => r.position === store.position());
        return answered ? toRoundResult(answered) : null;
      }),
      roundScore: computed(() => store.results().find(r => r.position === store.position())?.score ?? 0),
      /** D'où viennent les points du morceau en cours (palier, moitié, seconde tentative) ; `null` quand rien n'est trouvé ou que les réglages manquent. */
      roundBreakdown: computed(() => {
        const settings = store.settings();
        const answered = store.results().find(r => r.position === store.position());
        return settings && answered ? scoreBreakdown(settings, answered) : null;
      }),
      roundDeezerTrackId: computed(() => store.results().find(r => r.position === store.position())?.deezerTrackId ?? null),
    };
  }),
  withMethods((store, api = inject(DailyApi), round = inject(TrackRoundStore), sessionLoader = inject(SessionLoader), home = inject(HomeStore), sounds = inject(SoundService)) => {
    // L'écoute et les indices se suivent au serveur dans l'ordre : le serveur garde le maximum vu (piège 35).
    const sync = createRoundSync({
      mode: 'daily',
      isPlaying: () => store.phase() === 'playing', sessionId: () => store.sessionId(), position: () => store.position(), hasHint: () => store.hint() !== null,
      hintLoading: () => store.hintLoading(), sendListening: (position, seconds) => api.updateListening(store.sessionId(), position, seconds),
      requestHint: position => api.requestHint(store.sessionId(), position), patch: state => patchState(store, state),
    });

    /**
     * Redemande l'extrait d'un morceau à une adresse fraîche (la signature Deezer expire, piège 14) : la reprise de la partie en donne
     * de neuves. `null` : Deezer n'a plus d'extrait pour ce morceau (retiré en cours de journée). Une partie qui ne se reprend plus
     * (finie ailleurs) est un échec : la manche garde son adresse.
     */
    const refreshPreview = async (position: number): Promise<string | null> => {
      const outcome = await api.start();
      if (outcome.kind !== 'ok') throw new Error(`daily.refresh_preview: ${outcome.kind}`);
      patchState(store, { tracks: outcome.session.tracks });
      return outcome.session.tracks.find(t => t.position === position)?.previewUrl || null;
    };

    // Les règles de la manche (paliers, points en jeu, reprise, seconde tentative) sont celles de tous les modes : `roundConfigOf`.
    const configOf = (position: number, settings: DailySettings, resumed: ResumedTrack | null): RoundConfig => {
      const slot = store.tracks().find(t => t.position === position);
      return roundConfigOf({ position, previewUrl: slot?.previewUrl, waveform: { waveform: slot?.waveform ?? null }, settings, resumed, deviceListenedSeconds: sync.unreceivedSeconds(position), refreshPreviewUrl: () => refreshPreview(position) });
    };

    /** Redemande l'adresse jusqu'à trois fois (Deezer peut répondre tard) ; si elle manque encore, le morceau se passe comme un morceau sans extrait. */
    const fetchPreview = async (position: number): Promise<void> => {
      for (let attempt = 0; attempt < PREVIEW_ATTEMPTS; attempt++) {
        try {
          await refreshPreview(position);
          return;
        } catch {
          await new Promise(resolve => setTimeout(resolve, PREVIEW_RETRY_DELAY_MS));
        }
      }
    };

    /** Donne l'extrait d'un morceau à venir au morceau de cette position, sans toucher aux autres. */
    const setPreviewUrl = (position: number, previewUrl: string | null) =>
      patchState(store, { tracks: store.tracks().map(t => (t.position === position ? { ...t, previewUrl } : t)) });

    /** Lance la manche d'un morceau. Appelé après un clic du joueur, jamais autrement. */
    const startTrack = (position: number, resumed: ResumedTrack | null) => {
      const settings = store.settings();
      if (!settings) return;
      // Le serveur ne donne l'adresse d'un morceau qu'avec la réponse au précédent : si elle manque (Deezer n'a pas répondu), on la redemande d'abord.
      if (store.tracks().find(t => t.position === position)?.previewUrl === null) {
        void fetchPreview(position).then(() => launchTrack(position, resumed));
        return;
      }
      launchTrack(position, resumed);
    };

    const launchTrack = (position: number, resumed: ResumedTrack | null) => {
      const settings = store.settings();
      if (!settings) return;
      sync.forget(position);
      const next = store.tracks().find(t => t.position === position + 1)?.previewUrl || null;
      patchState(store, { position, hint: resumed?.hint ?? null, hintError: null });
      round.start(configOf(position, settings, resumed), next);
    };

    const applySession = (session: StartedSession) => {
      patchState(store, {
        sessionId: session.sessionId,
        tracks: session.tracks,
        results: session.completedAnswers,
        hintsRemaining: session.hintsRemaining,
        phase: 'playing',
      });
      startTrack(session.nextPosition, session.currentTrack?.position === session.nextPosition ? session.currentTrack : null);
    };

    const ensureSettings = async (): Promise<DailySettings | null> => {
      const known = store.settings();
      if (known) return known;
      try {
        const settings = await api.settings();
        patchState(store, { settings });
        return settings;
      } catch {
        return null;
      }
    };

    /** La partie est finie ou abandonnée ailleurs, ou ici : plus rien à jouer, la manche et son son s'arrêtent. */
    const end = () => {
      round.reset();
      sync.closed();
      patchState(store, { phase: 'ended' });
    };

    /** Le serveur refuse la partie parce que le jour a changé : pas de fenêtre de grâce après minuit UTC (piège 18). */
    const isDayOver = async (error: unknown): Promise<boolean> => (await toAppError(error)).code === 'daily.abandoned';

    /** Minuit est passé en pleine manche : elle s'arrête, l'accueil montre où en est le nouveau jour (rien n'est dit « abandonné »). */
    const leaveDayOver = async (): Promise<RoundExit> => {
      end();
      try {
        home.setToday(await api.today());
      } catch {
        home.fail('error');
      }
      return 'home';
    };

    /** La page est détruite (retour pendant l'ouverture) : plus rien ne doit démarrer ni sonner. */
    let disposed = false;

    return {
      /** Le navigateur va demander « Quitter ? » : la page se fige, pas le son, qui dépasserait le palier (#980). */
      pauseAudio(): void {
        round.pauseAudio();
      },

      /** Appelé à la destruction de la page : un `begin()` en vol s'arrête avant de lancer un morceau. */
      dispose(): void {
        disposed = true;
      },

      /**
       * Arrivée sur la manche après le clic de l'accueil : crée (ou reprend) la partie, puis lance le premier morceau. `home` : rien
       * à jouer ici (déjà jouée ailleurs, pas de défi, échec), l'accueil le dit et la page y retourne.
       */
      async begin(): Promise<RoundExit> {
        // Déjà déverrouillé par le clic de l'accueil (sans effet) ; sinon un essai de plus, qui ne coûte rien.
        round.unlockAudio();
        sounds.unlock();
        patchState(store, { phase: 'starting' });
        await sessionLoader.ensureGuest();
        const settings = await ensureSettings();
        if (disposed) return 'home';
        if (!settings) {
          patchState(store, { phase: 'ended' });
          home.fail('error');
          return 'home';
        }
        const outcome = await api.start();
        switch (outcome.kind) {
          case 'ok':
            home.roundStarted(outcome.session.streak);
            if (disposed) {
              // Le joueur est déjà revenu à l'accueil : la partie existe, l'accueil la relit (tuile de reprise), aucun son.
              void home.init();
              return 'home';
            }
            applySession(outcome.session);
            return 'playing';
          case 'already_played':
            end();
            home.enterAlreadyPlayed(outcome.abandoned);
            return 'home';
          case 'no_challenge':
            patchState(store, { phase: 'ended' });
            home.fail('no_challenge');
            return 'home';
          case 'admin_locked':
            patchState(store, { phase: 'ended' });
            // L'accueil relit l'état du jour : sa carte montre le bouton désactivé.
            void home.init();
            return 'home';
          default:
            patchState(store, { phase: 'ended' });
            home.fail('error');
            return 'home';
        }
      },

      /**
       * Retour de l'onglet au premier plan en pleine partie : relit l'état du jour. Une partie finie ou abandonnée ailleurs arrête la manche
       * (`home` : l'accueil montre « déjà joué ») ; jamais de retour à l'accueil pour une partie qui continue.
       */
      async refresh(): Promise<RoundExit> {
        if (store.phase() !== 'playing') return 'playing';
        let today;
        try {
          today = await api.today();
        } catch {
          return 'playing';
        }
        if (store.phase() !== 'playing') return 'playing';
        // Dernier morceau répondu : le serveur dit déjà « déjà joué », mais le joueur doit encore passer par le récap.
        const lastAnswered = store.tracks().length > 0 && store.results().length >= store.tracks().length;
        if (lastAnswered) {
          home.setToday(today);
          return 'playing';
        }
        // Une partie en cours se relit « resumable » : tout autre état veut dire que le jour a changé sous elle (pas de fenêtre de grâce).
        if (today.state === 'can_start' || today.state === 'no_challenge') {
          end();
          home.setToday(today);
          return 'home';
        }
        if (today.state !== 'already_played' && today.state !== 'abandoned') {
          home.setToday(today);
          return 'playing';
        }
        end();
        home.setToday(today);
        home.enterAlreadyPlayed(today.state === 'abandoned');
        return 'home';
      },

      /** Abandonne la partie en cours : l'accueil montre « déjà joué ». `true` si c'est fait (la page retourne à l'accueil). */
      async abandon(): Promise<boolean> {
        patchState(store, { abandonLoading: true });
        try {
          await api.abandon(store.sessionId());
          end();
          home.enterAlreadyPlayed(true);
          return true;
        } catch (error) {
          // Minuit est passé : la partie ne se joue plus, la page retourne à l'accueil. Sinon elle reste en cours et le joueur peut réessayer.
          if (await isDayOver(error)) {
            await leaveDayOver();
            return true;
          }
          return false;
        } finally {
          patchState(store, { abandonLoading: false });
        }
      },

      /**
       * La manche rend la réponse à envoyer : le serveur la corrige, puis la manche la révèle. Sur un échec définitif (l'adaptateur a déjà
       * réessayé), rien n'est enregistré et le joueur reste sur le morceau avec « Réessayer » (piège 32).
       */
      async submit(submission: RoundSubmission): Promise<RoundExit> {
        try {
          const outcome = await api.submitAnswer(store.sessionId(), {
            position: submission.trackId,
            listenedSeconds: submission.listenedSeconds,
            wasExtended: submission.wasExtended,
            artist: submission.artist,
            title: submission.title,
            keepFound: submission.keepFound,
          });
          sync.answered(submission.trackId, submission.listenedSeconds);
          applyAnswerOutcome({ round, sounds, results: store.results, setResults: results => patchState(store, { results }) }, outcome);
          if (outcome.kind === 'answered' && submission.trackId < store.trackCount()) {
            // L'extrait du morceau suivant arrive avec la réponse (piège 31) ; sans lui, il se redemande en arrière-plan pendant la révélation.
            setPreviewUrl(submission.trackId + 1, outcome.nextPreviewUrl);
            if (outcome.nextPreviewUrl === null) void refreshPreview(submission.trackId + 1).catch(() => undefined);
          }
          return 'playing';
        } catch (error) {
          // Minuit est passé en pleine manche : « Réessayer » referait le même refus sans fin, la manche s'arrête.
          if (await isDayOver(error)) return leaveDayOver();
          round.submissionFailed();
          return 'playing';
        }
      },

      /**
       * « Piste suivante » (un clic) : le morceau suivant, ou la fin de partie après le dernier (`home` : le résultat se lit sur l'accueil,
       * que la page rejoint).
       */
      nextTrack(): RoundExit {
        round.unlockAudio();
        sounds.unlock();
        if (!store.isLastTrack()) {
          startTrack(store.position() + 1, null);
          return 'playing';
        }
        const results = store.results();
        const trackCount = store.trackCount();
        end();
        sounds.play('finish');
        home.finishGame(results, trackCount);
        return 'home';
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

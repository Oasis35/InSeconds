import { DOCUMENT } from '@angular/common';
import { DestroyRef, computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { SoundService } from '../../core/sound/sound.service';
import { ListeningReporter, followChosenListening } from '../../gameplay/data-access/round-listening';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { HintError, hintLevelAt, firstHintSeconds, RoundHint } from '../../gameplay/domain/hint';
import { answerSound } from '../../gameplay/domain/answer-sound';
import { scoreBreakdown } from '../../gameplay/domain/score-breakdown';
import { stakeAt } from '../../gameplay/domain/stake';
import { RoundSubmission } from '../../gameplay/domain/track-round';
import { LiveBoardPlayer, LiveOther, LivePlayer, LiveReaction, Reacted, LiveReveal, LiveState, LiveStop, LiveTrip, LiveVote, RiderChanges, secondsLeft, refreshDelay, riderChanges, keepFinished, ownLine, toRoundResult, tripPosition, withCompanions } from '../domain/live-state';
import { finalStanding, rankTrack } from '../domain/track-ranking';
import { FoundStep, foundSteps, keepOnBoard, rankBoard } from '../domain/live-board';
import { LiveStandings, NO_STANDINGS } from '../domain/live-standings';
import { RecordOutcome, recordOutcome } from '../domain/record-outcome';
import { LiveApi, LiveOutcome } from './live.api';
import { LiveFeed } from './live.feed';

/** L'état du train se relit à ce rythme : c'est aussi le signe de présence du joueur (le serveur n'attend plus un absent après 10 s). */
export const LIVE_POLL_MS = 2000;
/** Les chronos avancent sur l'appareil entre deux relectures. */
export const LIVE_TICK_MS = 200;
/** En direct, la relecture n'est plus qu'un filet et le signe de présence : sous le délai d'absence du serveur (6 s au moins). */
export const LIVE_SAFETY_POLL_MS = 4000;
/** Une arrivée ou un départ s'annonce ce temps-là. */
export const RIDER_NEWS_MS = 4000;
/** Une ou deux relectures ratées ne se disent pas ; au-delà, l'écran le dit et continue d'essayer. */
const FAILURES_BEFORE_OFFLINE = 3;

/**
 * Ce que montre la page : `loading` (première lecture), `closed` (mode fermé), `not_allowed` (pas testeur), `board` (« Monter »), `waiting` (à bord, son
 * premier morceau n'est pas parti), `round` (son morceau, puis son résultat), `ended` (la fin du trajet).
 */
export type LiveScreen = 'loading' | 'closed' | 'not_allowed' | 'board' | 'waiting' | 'round' | 'ended';

interface LiveStoreState {
  train: LiveState | null;
  /** Quand `train` a été reçu, et maintenant (horloge monotone de la page). */
  receivedAt: number;
  now: number;
  refusal: 'closed' | 'not_allowed' | null;
  failures: number;
  /** Le joueur a appuyé sur « Monter » dans cette page : sans ce geste, le son ne peut pas partir (page rechargée comprise). */
  joined: boolean;
  boarding: boolean;
  /** « Monter » n'a pas abouti (panne, réseau) : l'écran le dit à côté du bouton. */
  boardFailed: boolean;
  /** Le numéro de l'arrêt dont la manche est lancée ; 0 avant. */
  startedStop: number;
  hintLoading: boolean;
  /** Ce qui a fait échouer la dernière demande d'indice sur cet arrêt. */
  hintError: HintError | null;
  /** Le résultat de cet arrêt, gardé même si le train repart sans lui (son trajet est fini, les autres continuent). */
  reveal: LiveReveal | null;
  /** Les autres joueurs de cet arrêt, une fois son résultat connu ; gardés comme lui. */
  others: readonly LiveOther[];
  /** Les mêmes, avec leurs points d'avant cet arrêt : le classement de la partie, connu dès le départ du morceau. */
  boardPlayers: readonly LiveBoardPlayer[];
  /** Sa réaction à cet arrêt, gardée comme son résultat. */
  ownReaction: LiveReaction | null;
  /** Le morceau s'est fini sans que cette page voie le résultat de tous (téléphone en veille) : aucune place ne s'annonce. */
  incomplete: boolean;
  /** Ceux avec qui ce trajet s'est joué, dès que cette page les a vus sur un de ses morceaux. */
  companions: readonly LivePlayer[];
  /** La dernière arrivée ou le dernier départ, et jusqu'à quand l'annoncer. */
  news: (RiderChanges & { readonly until: number }) | null;
  /** « Voir le résultat » : le trajet terminé à l'écran, gardé même si le serveur l'oublie. */
  ended: LiveTrip | null;
  /** La meilleure partie de chacun, lue une fois à la fin de ce trajet ; `null` avant. */
  standings: LiveStandings | null;
  /** Son meilleur trajet, gardé avec le compte ; `null` avant le premier. */
  record: number | null;
  /** Le trajet terminé face au record d'avant lui. */
  outcome: RecordOutcome | null;
}

/** Aucune manche à l'écran : ce qui appartient à un arrêt s'oublie d'un bloc. */
const NO_ROUND = { startedStop: 0, reveal: null, others: [], boardPlayers: [], ownReaction: null, hintError: null } satisfies Partial<LiveStoreState>;

const initialState: LiveStoreState = {
  train: null, receivedAt: 0, now: 0, refusal: null, failures: 0, joined: false, boarding: false, boardFailed: false,
  ...NO_ROUND, hintLoading: false, incomplete: false, companions: [], news: null, ended: null, standings: null, record: null, outcome: null,
};

/**
 * Le live vu du téléphone : l'état du train relu toutes les deux secondes, et la manche du jeu (`TrackRoundStore`) lancée au départ de chaque morceau. Le
 * serveur seul fait avancer le train ; ici, les chronos ne font que l'afficher. À fournir à la page, avec `TrackRoundStore`.
 */
export const LiveStore = signalStore(
  withState<LiveStoreState>(initialState),
  withComputed(store => {
    const elapsed = () => store.now() - store.receivedAt();
    const stop = computed(() => store.train()?.stop ?? null);
    /** Le temps qui reste au morceau en cours, le sien ou celui des autres. */
    const remaining = computed(() => secondsLeft(stop()?.remainingSeconds ?? 0, elapsed()));
    /** Le classement du morceau dont le résultat est à l'écran ; vide sans autre joueur. */
    const ranking = computed(() => {
      const reveal = store.reveal();
      return reveal && store.others().length ? rankTrack(ownLine(reveal), store.others()) : [];
    });
    return {
      screen: computed((): LiveScreen => {
        const refusal = store.refusal();
        if (refusal) return refusal;
        if (store.ended()) return 'ended';
        if (!store.train()) return 'loading';
        if (!store.joined()) return 'board';
        return store.startedStop() > 0 ? 'round' : 'waiting';
      }),
      remaining,
      riders: computed(() => store.train()?.riders ?? []),
      ranking,
      /** Sa place sur ce morceau, une fois fini pour tous. */
      standing: computed(() => store.incomplete() ? null : finalStanding(ranking())),
      /** Le classement de la partie (écran large) : ses points et ceux des autres joueurs du morceau ; vide seul. */
      tripRanking: computed(() => {
        if (!store.boardPlayers().length) return [];
        const reveal = store.reveal();
        const total = (store.ended() ?? store.train()?.trip)?.totalScore ?? 0;
        const lines = rankBoard({ before: total - (reveal?.score ?? 0), answered: !reveal && !!stop()?.sent, reveal }, store.boardPlayers(), store.others());
        return store.incomplete() ? lines.map(line => ({ ...line, rank: null })) : lines;
      }),
      /** Qui a trouvé à quel palier (écran large) ; vide avant son résultat, ou seul. */
      found: computed((): readonly FoundStep[] => {
        const reveal = store.reveal();
        return reveal && store.others().length ? foundSteps((store.train()?.durationScores ?? []).map(d => d.seconds), ownLine(reveal), store.others()) : [];
      }),
      /** Les réactions au morceau dont le résultat est à l'écran, la sienne comprise. */
      reactions: computed((): readonly Reacted[] => {
        const own = store.ownReaction();
        return [...(own ? [{ pseudo: '', friend: false, you: true, reaction: own }] : []),
          ...store.others().flatMap(({ pseudo, friend, reaction }) => (reaction ? [{ pseudo, friend, you: false, reaction }] : []))];
      }),
      /** Où en est la partie face à son record ; `null` sans record, ou avant son résultat. */
      toRecord: computed(() => {
        const trip = store.train()?.trip;
        const outcome = trip && store.reveal() ? recordOutcome(trip.totalScore, trip.recordBefore) : null;
        return outcome && outcome.kind !== 'first' ? outcome : null;
      }),
      /** « 4 réponses sur 8 » pendant qu'il cherche ou attend le résultat ; `null` seul, ou tant que personne n'a répondu. */
      answers: computed(() => {
        const s = stop();
        if (!s || s.number !== store.startedStop() || store.reveal()) return null;
        const count = s.answered.length + (s.sent ? 1 : 0);
        return s.players > 1 && count > 0 ? { count, players: s.players } : null;
      }),
      /** Sa réaction au morceau dont le résultat est à l'écran ; `canReact` : ce morceau est encore celui du train et d'autres y sont. */
      reaction: computed((): LiveReaction | null => { const s = stop(); return s && s.number === store.startedStop() ? s.reaction : null; }),
      canReact: computed(() => stop()?.number === store.startedStop() && store.reveal() !== null && store.others().length > 0),
      /** Son vote sur ce même morceau ; `canVote` : seul aussi, dès que son résultat est à l'écran. */
      vote: computed((): LiveVote | null => { const s = stop(); return s && s.number === store.startedStop() ? s.vote : null; }),
      canVote: computed(() => stop()?.number === store.startedStop() && store.reveal() !== null),
      /** Les indices accordés pour la partie ; 0 : la rangée ne se montre pas. */
      hintsPerTrip: computed(() => store.train()?.hints.perTrip ?? 0),
      hintsRemaining: computed(() => store.train()?.hints.remaining ?? 0),
      /** L'indice pris sur le morceau à l'écran. */
      hint: computed((): RoundHint | null => { const s = stop(); return s && s.number === store.startedStop() ? s.hint : null; }),
      firstHintSeconds: computed(() => firstHintSeconds(store.train()?.hints.unlockSeconds ?? [])),
      /** Sa réponse est partie, le résultat arrive pour tout le monde à la fin du morceau. */
      waitingReveal: computed(() => { const s = stop(); return !!s && s.number === store.startedStop() && s.sent && !store.reveal(); }),
      /** Qui a répondu au morceau qu'il cherche encore ; vide une fois son résultat à l'écran, qui en dit plus. */
      answered: computed((): readonly LivePlayer[] => { const s = stop(); return s && s.number === store.startedStop() && !store.reveal() ? s.answered : []; }),
      riderNews: computed((): RiderChanges | null => { const news = store.news(); return news && store.now() < news.until ? news : null; }),
      /** Les durées pleines, pour l'anneau des chronos. */
      trackSeconds: computed(() => stop()?.totalSeconds ?? 0),
      /** Les points d'un morceau entièrement trouvé au premier palier. */
      maxScore: computed(() => Math.max(0, ...(store.train()?.durationScores ?? []).map(d => d.score))),
      pauseSeconds: computed(() => store.train()?.pauseSeconds ?? 0),
      /** Le compte à rebours avant le prochain morceau ; `null` hors compte à rebours. */
      nextIn: computed(() => {
        const next = store.train()?.nextInSeconds ?? null;
        return next === null ? null : secondsLeft(next, elapsed());
      }),
      isPlaying: computed(() => store.train()?.phase === 'playing'),
      timeUp: computed(() => stop()?.number === store.startedStop() && store.reveal() === null && remaining() <= 0),
      waitingForOthers: computed(() => store.train()?.waitingForOthers ?? 0),
      trip: computed(() => store.ended() ?? store.train()?.trip ?? null),
      position: computed(() => tripPosition(store.train()?.trip ?? null, store.reveal() !== null)),
      /** Le joueur est encore à bord avec un trajet entamé (page rechargée) : « Reprendre » plutôt que « Monter ». */
      canResume: computed(() => { const trip = store.train()?.trip; return !!trip && !trip.completed; }),
      offline: computed(() => store.failures() >= FAILURES_BEFORE_OFFLINE),
      roundResult: computed(() => { const r = store.reveal(); return r ? toRoundResult(r) : null; }),
      breakdown: computed(() => { const r = store.reveal(); return r ? scoreBreakdown({ durationScores: store.train()?.durationScores ?? [] }, r) : null; }),
    };
  }),
  /** Le niveau d'indice que l'écoute choisie ouvre : il nomme le bouton, le serveur décide. */
  withComputed((store, round = inject(TrackRoundStore)) => ({
    hintLevelOffered: computed(() => hintLevelAt(store.train()?.hints.unlockSeconds ?? [], round.chosenSeconds())),
  })),
  withMethods((store, api = inject(LiveApi), round = inject(TrackRoundStore), sounds = inject(SoundService), feed = inject(LiveFeed)) => {
    let disposed = false;
    /** Monte à chaque demande : seule la réponse à la dernière compte, une plus ancienne arrivée en retard rendrait un état dépassé. */
    let epoch = 0;
    /** Le record se demande une fois, dès que le serveur a dit le mode ouvert à ce joueur. */
    let recordAsked = false;
    /** Le numéro du trajet sur cette page : la réponse d'un envoi parti d'un trajet quitté ne compte plus. */
    let ride = 0;
    const listening = new ListeningReporter((stopNumber, seconds) => api.listened(stopNumber, seconds));

    const startRound = (stop: LiveStop, train: LiveState) => {
      patchState(store, { ...NO_ROUND, startedStop: stop.number, incomplete: false });
      listening.forget(stop.number);
      round.start({
        trackId: stop.number,
        previewUrl: stop.previewUrl,
        waveform: stop.waveform,
        listen: {
          steps: train.durationScores.map(d => d.seconds), extendable: true,
          stake: seconds => stakeAt({ durationScores: train.durationScores, retryScorePercent: 0 }, seconds),
        },
        listenedFloor: stop.listenedSeconds > 0 ? stop.listenedSeconds : null,
        // Une lecture qui échoue se relance d'elle-même (pièges 14 et 33). Le live rend toujours la même adresse, donnée au départ du morceau.
        refreshPreviewUrl: () => Promise.resolve(stop.previewUrl),
      });
    };

    /** Le résultat est connu : la manche le montre d'où qu'elle en soit (réponse partie, temps écoulé, extrait illisible, page rechargée). */
    const showReveal = (stop: LiveStop) => {
      if (!stop.reveal || round.phase() === 'revealed') return;
      patchState(store, { reveal: stop.reveal });
      const empty = { artist: null, title: null };
      if (round.phase() === 'submit-error') round.retrySubmission();
      else if (round.phase() !== 'submitting' && !round.skipUnplayable()) round.timeUp(empty);
      round.reveal();
      sounds.play(answerSound(stop.reveal.artistCorrect, stop.reveal.titleCorrect));
    };

    const keepBest = (score: number | null) => {
      if (score !== null && score > (store.record() ?? 0)) patchState(store, { record: score });
    };

    const loadRecord = async (): Promise<void> => {
      if (recordAsked) return;
      recordAsked = true;
      const record = await api.record();
      if (!disposed) keepBest(record);
    };

    /** Le trajet est fini : il se compare au record d'avant lui, que le serveur rend avec le trajet. */
    const settle = (trip: LiveTrip) => {
      patchState(store, { outcome: recordOutcome(trip.totalScore, trip.recordBefore) });
      keepBest(trip.recordBefore);
      keepBest(trip.totalScore);
    };

    /** Une lecture perdue garde les classements déjà là ; sans eux, l'écran dit avec qui la partie s'est jouée. */
    const loadStandings = async (): Promise<void> => {
      const from = ride;
      const standings = await api.standings();
      if (!disposed && from === ride && store.ended()) patchState(store, { standings: standings ?? store.standings() ?? NO_STANDINGS });
    };

    /** La fin du trajet à l'écran, avec les classements du moment. */
    const end = (trip: LiveTrip) => {
      patchState(store, { ended: trip, standings: null });
      void loadStandings();
    };

    /** Son morceau est fini pour tous : qui cherchait encore n'« écoute » plus, et sans son résultat aucune place ne s'annonce. */
    const dropSearching = () => {
      const others = store.others().filter(o => o.done);
      if (others.length === store.others().length) return;
      patchState(store, { others, boardPlayers: keepOnBoard(store.boardPlayers(), [], others), incomplete: true });
    };

    /** Le morceau en cours se joue sans lui. */
    const watch = (stop: LiveStop, trip: LiveTrip | null) => {
      if (stop.number === store.startedStop()) return;
      if (store.startedStop() > 0 && !store.reveal()) {
        // Le train est reparti sans lui en pleine manche (téléphone en veille) : elle ne se répond plus, il attend le suivant, ou son trajet est fini.
        round.reset();
        patchState(store, NO_ROUND);
        if (trip?.completed) end(trip);
      } else dropSearching();
    };

    /** Le direct se connecte une fois à bord, s'il est ouvert ; sinon il se referme. */
    const follow = (train: LiveState) => {
      if (train.push && store.joined()) void feed.open();
      else feed.close();
    };

    /** En montant, on découvre qui est là : ce n'est pas une arrivée. */
    const announce = (before: LiveState | null, after: LiveState, now: number) => {
      if (!before?.aboard || !after.aboard) return;
      const changes = riderChanges(before.riders, after.riders);
      if (changes.joined.length || changes.left.length) patchState(store, { news: { ...changes, until: now + RIDER_NEWS_MS } });
    };

    /** Réponse déjà partie (page rechargée, envoi cru perdu) : la manche attend le résultat sans rien renvoyer. */
    const awaitResult = () => {
      if (round.phase() === 'submit-error') round.retrySubmission();
      else if (round.phase() !== 'submitting') round.timeUp({ artist: null, title: null });
    };

    /** Relit les autres joueurs de son morceau ; qui avait fini puis a quitté garde sa ligne. */
    const keepOthers = (stop: LiveStop): void => {
      const others = keepFinished(store.others(), stop.others);
      patchState(store, { others, boardPlayers: keepOnBoard(store.boardPlayers(), stop.board, others), ownReaction: stop.reaction });
    };

    /** La fin est à l'écran, le jeu continue sans lui. */
    const refreshEnd = (before: LiveState | null, train: LiveState) => {
      // L'attente du dernier morceau n'est connue qu'une fois celui-ci fini pour tous.
      if (train.trip?.completed) patchState(store, { ended: train.trip });
      // Le classement de la partie finit de se remplir : les autres terminent son dernier morceau.
      if (train.stop?.playing && train.stop.number === store.startedStop()) keepOthers(train.stop);
      else dropSearching();
      // Un morceau vient de finir : un ami a peut-être terminé sa partie avec lui.
      if (before?.phase === 'playing' && train.phase !== 'playing') void loadStandings();
    };

    const receive = (incoming: LiveState) => {
      const now = performance.now();
      const latest = store.train();
      // Un état arrivé en retard (route et direct se croisent) ne remplace pas un plus récent, déjà là : on rejoue celui-ci.
      const train = latest && incoming.sequence < latest.sequence ? latest : incoming;
      if (train === latest) patchState(store, { now, failures: 0, refusal: null });
      else {
        patchState(store, { train, receivedAt: now, now, failures: 0, refusal: null });
        announce(latest, train, now);
      }
      follow(train);
      // Avant tout le reste : un trajet terminé pendant que la page était fermée compte aussi pour le record.
      if (train.trip?.completed) settle(train.trip);
      if (store.ended()) {
        refreshEnd(latest, train);
        return;
      }
      if (!store.joined()) return;
      if (!train.aboard) {
        // Oublié par le serveur (longue absence, redémarrage de l'API) : on remonte par le bouton.
        round.reset();
        patchState(store, { ...NO_ROUND, joined: false });
        return;
      }
      const stop = train.stop;
      // La réponse à un envoi peut arriver après le départ du morceau suivant : l'écran ne revient jamais en arrière.
      if (!stop || stop.number < store.startedStop()) return;
      if (!stop.playing) {
        watch(stop, train.trip);
        return;
      }
      if (stop.number !== store.startedStop()) startRound(stop, train);
      if (stop.sent) awaitResult();
      showReveal(stop);
      keepOthers(stop);
      patchState(store, { companions: withCompanions(store.companions(), stop.others) });
    };

    const accept = (outcome: LiveOutcome): boolean => {
      if (disposed) return false;
      if (outcome.kind === 'ok') {
        void loadRecord();
        receive(outcome.state);
        return true;
      }
      if (outcome.kind === 'closed' || outcome.kind === 'not_allowed') {
        round.reset();
        feed.close();
        patchState(store, { refusal: outcome.kind, ...NO_ROUND, joined: false, ended: null });
      } else if (outcome.kind === 'error') {
        patchState(store, { failures: store.failures() + 1 });
      }
      return false;
    };

    const refresh = async (): Promise<void> => {
      const startedAt = ++epoch;
      const outcome = await api.state();
      if (startedAt === epoch) accept(outcome);
    };

    return {
      refresh,
      tick(): void {
        patchState(store, { now: performance.now() });
      },
      dispose(): void {
        disposed = true;
        feed.close();
      },
      /** L'état poussé par le direct : il passe par le même chemin qu'une relecture. */
      pushed(train: LiveState): void {
        if (!disposed) receive(train);
      },

      /** « Monter », « Reprendre » ou « Rester à bord » : toujours un clic, il déverrouille le son pour tout le trajet. */
      async board(): Promise<void> {
        if (store.boarding()) return;
        round.unlockAudio();
        sounds.unlock();
        epoch++;
        patchState(store, { boarding: true, boardFailed: false });
        const outcome = await api.board();
        epoch++;
        if (disposed) return;
        patchState(store, { boarding: false, boardFailed: outcome.kind === 'error' });
        if (outcome.kind === 'ok') {
          round.reset();
          ride++;
          // Un trajet repris garde ceux que cette page a déjà vus ; un nouveau repart de personne.
          const resumed = !!outcome.state.trip?.stops.length;
          patchState(store, { ...NO_ROUND, joined: true, outcome: null, ended: null, standings: null, companions: resumed ? store.companions() : [] });
        }
        accept(outcome);
      },

      /** Envoie la réponse. Refusée (temps écoulé, déjà reçue) : l'état du serveur dit ce qu'il en est. En panne : le joueur garde sa saisie et « Réessayer ». */
      async submit(submission: RoundSubmission): Promise<void> {
        epoch++;
        const from = ride;
        const outcome = await api.answer(submission);
        if (from !== ride) return;
        epoch++;
        if (accept(outcome) || disposed) return;
        if (outcome.kind === 'refused') await refresh();
        // Réponse déjà reçue et résultat retenu : la manche l'attend, ce n'est pas un échec.
        if (submission.trackId === store.startedStop() && round.phase() === 'submitting' && !store.waitingReveal()) round.submissionFailed();
      },

      /** Le refus ou la panne ne se disent pas : la réaction ne s'allume simplement pas. */
      async react(reaction: LiveReaction): Promise<void> {
        epoch++;
        const outcome = await api.react(store.startedStop(), reaction);
        epoch++;
        if (outcome.kind === 'ok') accept(outcome);
      },

      /** Comme au Défi du jour : l'écoute choisie part d'abord, c'est d'après elle que le serveur choisit le niveau (piège 55). */
      async takeHint(): Promise<void> {
        const stopNumber = store.startedStop();
        if (stopNumber === 0 || store.hint() || store.hintLoading()) return;
        patchState(store, { hintLoading: true, hintError: null });
        try {
          await listening.settled();
          if (disposed || stopNumber !== store.startedStop()) return;
          epoch++;
          const outcome = await api.hint(stopNumber);
          epoch++;
          if (disposed || stopNumber !== store.startedStop()) return;
          if (outcome.kind === 'ok') accept(outcome);
          // Plus d'indice : le stock a changé sur un autre appareil, l'état le redit.
          else if (outcome.kind === 'limit') await refresh();
          else patchState(store, { hintError: outcome.kind });
        } finally {
          if (!disposed) patchState(store, { hintLoading: false });
        }
      },

      /** Comme une réaction : perdu, le bouton ne s'allume pas et se retouche. */
      async castVote(vote: LiveVote): Promise<void> {
        epoch++;
        const outcome = await api.vote(store.startedStop(), vote);
        epoch++;
        if (outcome.kind === 'ok') accept(outcome);
      },

      syncListening(stopNumber: number, seconds: number): void {
        if (stopNumber === store.startedStop() && seconds > 0 && listening.isNew(stopNumber, seconds)) listening.report(stopNumber, seconds);
      },

      showEnd(): void {
        const trip = store.trip();
        if (!trip) return;
        round.reset();
        end(trip);
      },

      async leave(): Promise<void> {
        epoch++;
        ride++;
        round.reset();
        feed.close();
        patchState(store, { ...NO_ROUND, joined: false, ended: null });
        await api.leave();
        epoch++;
      },
    };
  }),
  withHooks({
    onInit(store) {
      const doc = inject(DOCUMENT);
      const feed = inject(LiveFeed);
      feed.onState(train => store.pushed(train));
      let timer: ReturnType<typeof setTimeout> | undefined;
      let stopped = false;
      const pause = () => {
        if (feed.connected) return LIVE_SAFETY_POLL_MS;
        return store.joined() ? refreshDelay(store.train(), performance.now() - store.receivedAt(), LIVE_POLL_MS) : LIVE_POLL_MS;
      };
      // Une relecture à la fois : la suivante part deux secondes après la réponse de la précédente, ou pile au départ du prochain morceau.
      const loop = async (): Promise<void> => {
        await store.refresh();
        if (!stopped) timer = setTimeout(() => void loop(), pause());
      };
      const ticker = setInterval(() => store.tick(), LIVE_TICK_MS);
      // Le retour sur la page n'attend pas : les minuteries d'un onglet caché dorment.
      const onVisibility = () => {
        if (doc.visibilityState === 'visible') void store.refresh();
      };
      doc.addEventListener('visibilitychange', onVisibility);
      followChosenListening(inject(TrackRoundStore), (stopNumber, seconds) => store.syncListening(stopNumber, seconds));
      inject(DestroyRef).onDestroy(() => {
        stopped = true;
        clearTimeout(timer);
        clearInterval(ticker);
        doc.removeEventListener('visibilitychange', onVisibility);
        store.dispose();
      });
      void loop();
    },
  }),
);

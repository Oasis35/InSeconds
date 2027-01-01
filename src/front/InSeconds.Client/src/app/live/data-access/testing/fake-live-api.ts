import { LiveStandings, NO_STANDINGS } from '../../domain/live-standings';
import { LiveBoardPlayer, LiveOther, LivePlayer, LiveReveal, LiveState, LiveStop } from '../../domain/live-state';
import { RoundSubmission } from '../../../gameplay/domain/track-round';
import { LiveApi, LiveEntry, LiveHintOutcome, LiveOutcome } from '../live.api';
import { LiveFeed } from '../live.feed';

export const LIVE_REVEAL: LiveReveal = {
  artistCorrect: true, titleCorrect: true, score: 850, listenedSeconds: 1, answered: true, correctArtist: 'Daft Punk', correctTitle: 'Get Lucky', coverUrl: null, deezerTrackId: 42,
};

export const LIVE_OTHERS: readonly LiveOther[] = [
  { pseudo: 'Léa', friend: true, done: false, artistCorrect: false, titleCorrect: false, score: 0, listenedSeconds: 0, reaction: null },
  { pseudo: 'Tom', friend: false, done: true, artistCorrect: true, titleCorrect: true, score: 1000, listenedSeconds: 0.5, reaction: 'bravo' },
];

export const LIVE_STOP: LiveStop = {
  number: 7, remainingSeconds: 60, totalSeconds: 60, playing: true, previewUrl: 'https://cdn.example/a.mp3', waveform: null, listenedSeconds: 0, reveal: null, players: 3, others: [], answered: [], board: [], reaction: null, sent: false, vote: null, hint: null,
};

/** Des joueurs par leur pseudo ; un `*` au bout : un ami. */
export const players = (...names: readonly string[]): readonly LivePlayer[] => names.map(name => {
  const friend = name.endsWith('*');
  return { pseudo: friend ? name.slice(0, -1) : name, friend };
});

/** Un train à l'arrêt, personne à bord. */
export const LIVE_PARKED: LiveState = {
  phase: 'parked', aboard: false, nextInSeconds: null, pauseSeconds: 5, waitingForOthers: 0, stop: null, trip: null,
  durationScores: [{ seconds: 0.5, score: 1000 }, { seconds: 1, score: 850 }, { seconds: 3, score: 550 }],
  push: false, sequence: 0, riders: [],
  hints: { perTrip: 2, remaining: 2, unlockSeconds: [1, 3, 5, 10] },
};

/** Le classement de la partie avant ce morceau. */
export const LIVE_BOARD: readonly LiveBoardPlayer[] = [
  { pseudo: 'Léa', friend: true, answered: false, points: 700, since: 1 },
  { pseudo: 'Tom', friend: false, answered: true, points: 0, since: 2 },
];

/** À bord, le premier morceau va partir. */
export const LIVE_ABOARD: LiveState = { ...LIVE_PARKED, phase: 'countdown', aboard: true, nextInSeconds: 5, trip: { length: 5, totalScore: 0, completed: false, averageAnswerSeconds: null, averageWaitSeconds: null, recordBefore: null, stops: [] } };

/** Le joueur cherche le morceau en cours. */
export const LIVE_PLAYING: LiveState = { ...LIVE_ABOARD, phase: 'playing', nextInSeconds: null, stop: LIVE_STOP };

/** Il a répondu : 850 points, les autres cherchent encore. */
export const LIVE_ANSWERED: LiveState = {
  ...LIVE_PLAYING, waitingForOthers: 2, stop: { ...LIVE_STOP, remainingSeconds: 21, reveal: LIVE_REVEAL, others: LIVE_OTHERS },
  trip: { length: 5, totalScore: 850, completed: false, averageAnswerSeconds: null, averageWaitSeconds: null, recordBefore: null, stops: [{ stopNumber: 7, artistCorrect: true, titleCorrect: true, score: 850 }] },
};

export const ok = (state: LiveState): LiveOutcome => ({ kind: 'ok', state });

/** Un faux adaptateur du live : il rend ce qu'on lui a posé et note les appels (sauf les relectures, comptées à part). */
export class FakeLiveApi {
  open = true;
  players = 0;
  friends: readonly string[] = [];
  best: number | null = null;
  ranked: LiveStandings | null = NO_STANDINGS;
  current: LiveOutcome = ok(LIVE_PARKED);
  boarded: LiveOutcome = ok(LIVE_ABOARD);
  answered: LiveOutcome = ok(LIVE_ANSWERED);
  hinted: LiveHintOutcome = { kind: 'error' };
  /** Si posée, retient la prochaine relecture (pour la croiser avec une action). */
  holdState: Promise<void> | null = null;
  reads = 0;
  readonly calls: string[] = [];

  access(): Promise<LiveEntry> {
    this.calls.push('access');
    return Promise.resolve({ open: this.open, players: this.players, friends: this.friends });
  }

  async state(): Promise<LiveOutcome> {
    this.reads++;
    const outcome = this.current;
    const hold = this.holdState;
    this.holdState = null;
    await hold;
    return outcome;
  }

  record(): Promise<number | null> {
    return Promise.resolve(this.best);
  }

  standings(): Promise<LiveStandings | null> {
    this.calls.push('standings');
    return Promise.resolve(this.ranked);
  }

  board(): Promise<LiveOutcome> {
    this.calls.push('board');
    return Promise.resolve(this.boarded);
  }

  answer(submission: RoundSubmission): Promise<LiveOutcome> {
    this.calls.push(`answer:${submission.trackId}:${submission.artist ?? ''}`);
    return Promise.resolve(this.answered);
  }

  hint(stopNumber: number): Promise<LiveHintOutcome> {
    this.calls.push(`hint:${stopNumber}`);
    return Promise.resolve(this.hinted);
  }

  react(stopNumber: number, reaction: string): Promise<LiveOutcome> {
    this.calls.push(`react:${stopNumber}:${reaction}`);
    return Promise.resolve(this.current);
  }

  vote(stopNumber: number, vote: string): Promise<LiveOutcome> {
    this.calls.push(`vote:${stopNumber}:${vote}`);
    return Promise.resolve(this.current);
  }

  listened(stopNumber: number, seconds: number): Promise<void> {
    this.calls.push(`listened:${stopNumber}:${seconds}`);
    return Promise.resolve();
  }

  leave(): Promise<void> {
    this.calls.push('leave');
    return Promise.resolve();
  }
}

/** Un faux direct : `push` livre un état comme le ferait le serveur. */
export class FakeLiveFeed {
  connected = false;
  opens = 0;
  private receive: (state: LiveState) => void = () => undefined;

  onState(receive: (state: LiveState) => void): void {
    this.receive = receive;
  }

  open(): Promise<void> {
    if (!this.connected) this.opens++;
    this.connected = true;
    return Promise.resolve();
  }

  close(): void {
    this.connected = false;
  }

  push(state: LiveState): void {
    this.receive(state);
  }
}

export const provideFakeLiveApi = (fake: FakeLiveApi, feed = new FakeLiveFeed()) => [
  { provide: LiveApi, useValue: fake },
  { provide: LiveFeed, useValue: feed },
];

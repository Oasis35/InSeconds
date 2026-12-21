import { PlayAnswer, PlayChallenge, StartedPlay } from '../../domain/play';
import { PlaylistPlayApi, PlaySubmitOutcome, StartOutcome, ViewOutcome } from '../playlist-play.api';
import { HintOutcome } from '../../../gameplay/domain/hint';

export const PLAY_CHALLENGE: PlayChallenge = {
  code: 'ABCD2345', title: 'Road trip été 2019', coverUrl: null, trackCount: 3, creatorScore: null, creatorPseudo: null, groupChallenge: null,
  settings: {
    allowedDurationsSeconds: [0.5, 1, 3, 5, 10], retryScorePercent: 70, hintsPerChallenge: 2, hintUnlockSeconds: [1, 3, 5, 10],
    durationScores: [{ seconds: 0.5, score: 1000 }, { seconds: 1, score: 850 }, { seconds: 3, score: 600 }, { seconds: 5, score: 400 }, { seconds: 10, score: 200 }],
  },
};

export const PLAY_STARTED: StartedPlay = {
  sessionId: 7, tracks: [1, 2, 3].map(position => ({ position, previewUrl: `https://cdn.example/p${position}.mp3` })), isCompleted: false,
  nextPosition: 1, answers: [], currentTrack: null, hintsRemaining: 2, canRedraw: false, progress: null, standing: null,
};

export const PLAY_ANSWER = (position: number, score = 850): PlayAnswer => ({
  position, artistCorrect: true, titleCorrect: true, score, listenedSeconds: 1, correctArtist: 'Daft Punk', correctTitle: 'Get Lucky', deezerTrackId: 42, coverUrl: null,
});

/** Un faux adaptateur du jeu sur playlist : il rend ce qu'on lui a posé et note les appels. */
export class FakePlaylistPlayApi {
  view: ViewOutcome = { kind: 'ok', challenge: PLAY_CHALLENGE };
  start: StartOutcome = { kind: 'ok', play: PLAY_STARTED };
  submit: PlaySubmitOutcome | Error = { kind: 'answered', answered: PLAY_ANSWER(1), standing: null };
  hint: HintOutcome = { kind: 'error' };
  abandon = true;
  /** Vrai : l'écoute n'arrive plus au serveur (hors réseau). */
  listeningDown = false;
  readonly calls: string[] = [];
}

export function provideFakePlaylistPlayApi(fake: FakePlaylistPlayApi) {
  return {
    provide: PlaylistPlayApi,
    useValue: {
      view: (code: string) => { fake.calls.push(`view:${code}`); return Promise.resolve(fake.view); },
      start: (code: string) => { fake.calls.push(`start:${code}`); return Promise.resolve(fake.start); },
      updateListening: (sessionId: number, position: number, seconds: number) => { fake.calls.push(`listening:${sessionId}:${position}:${seconds}`); return fake.listeningDown ? Promise.reject(new Error('réseau')) : Promise.resolve(); },
      abandon: (sessionId: number) => { fake.calls.push(`abandon:${sessionId}`); return Promise.resolve(fake.abandon); },
      requestHint: (sessionId: number, position: number) => { fake.calls.push(`hint:${sessionId}:${position}`); return Promise.resolve(fake.hint); },
      submitAnswer: (sessionId: number, submission: { trackId: number }) => {
        fake.calls.push(`answer:${sessionId}:${submission.trackId}`);
        return fake.submit instanceof Error ? Promise.reject(fake.submit) : Promise.resolve(fake.submit);
      },
    },
  };
}

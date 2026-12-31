import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { LIVE_API_BASE_URL, LiveClient } from '../../api/live/api.generated';
import { flushMicrotasks } from '../../core/testing/settle';
import { LiveApi, LiveOutcome, STATE_TIMEOUT_MS } from './live.api';

describe('LiveApi', () => {
  let http: HttpTestingController;
  let api: LiveApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), { provide: LIVE_API_BASE_URL, useValue: '' }, LiveClient, LiveApi] });
    http = TestBed.inject(HttpTestingController);
    api = TestBed.inject(LiveApi);
  });

  const body = (value: unknown) => new Blob([JSON.stringify(value)], { type: 'application/json' });
  const refuse = async <T = LiveOutcome>(call: Promise<T>, status: number, code?: string): Promise<T> => {
    http.expectOne(() => true).flush(body(code ? { code, status } : {}), { status, statusText: 'x' });
    return call;
  };

  it('traduit l\'état : les champs absents deviennent `null`, les paliers gardent leurs points', async () => {
    const call = api.state();
    http.expectOne('/api/live').flush(body({
      phase: 'playing', aboard: true, pauseSeconds: 5, waitingForOthers: 1, stop: { number: 3, remainingSeconds: 12.5, totalSeconds: 60, playing: true, listenedSeconds: 1, sent: false, players: 2,
        others: [{ pseudo: 'Tom', friend: true, done: true, artistCorrect: true, titleCorrect: false, score: 275, listenedSeconds: 3, reaction: 'bravo' }], answered: [{ pseudo: 'Tom', friend: true }], board: [{ pseudo: 'Tom', friend: true, answered: true, points: 700, since: 2 }], vote: 'less',
        hint: { level: 1, facts: [{ kind: 'decade', value: '1990' }] } },
      trip: { length: 5, totalScore: 0, completed: false, stops: [] }, durations: [{ seconds: 0.5, score: 1000 }], riders: [{ pseudo: 'Tom', friend: true }],
      hints: { perTrip: 2, remaining: 1, unlockSeconds: [1, 3] },
    }));
    expect(await call).toEqual({
      kind: 'ok',
      state: {
        phase: 'playing', aboard: true, nextInSeconds: null, pauseSeconds: 5, waitingForOthers: 1,
        stop: { number: 3, remainingSeconds: 12.5, totalSeconds: 60, playing: true, previewUrl: null, waveform: null, listenedSeconds: 1, reveal: null, reaction: null, sent: false, vote: 'less', players: 2,
          others: [{ pseudo: 'Tom', friend: true, done: true, artistCorrect: true, titleCorrect: false, score: 275, listenedSeconds: 3, reaction: 'bravo' }], answered: [{ pseudo: 'Tom', friend: true }], board: [{ pseudo: 'Tom', friend: true, answered: true, points: 700, since: 2 }], hint: { level: 1, facts: [{ kind: 'decade', value: '1990' }] } },
        trip: { length: 5, totalScore: 0, completed: false, averageAnswerSeconds: null, averageWaitSeconds: null, recordBefore: null, stops: [] }, durationScores: [{ seconds: 0.5, score: 1000 }], riders: [{ pseudo: 'Tom', friend: true }], hints: { perTrip: 2, remaining: 1, unlockSeconds: [1, 3] },
      },
    });
  });

  it('lit les classements de fin de partie, `null` en cas de refus', async () => {
    const own = { rank: 12, pseudo: 'Moi', you: true, friend: false, score: 1850 };
    const first = { rank: 1, pseudo: 'Nico', you: false, friend: false, score: 4250 };
    const everyone = { today: true, players: 34, rows: [first], own };
    const read = api.standings();
    http.expectOne(r => r.url.endsWith('/api/live/standings')).flush(new Blob([JSON.stringify({ group: null, everyone })]));
    expect(await read).toEqual({ group: null, everyone });

    const refused = api.standings();
    http.expectOne(r => r.url.endsWith('/api/live/standings')).flush(new Blob(['{}']), { status: 403, statusText: 'Refus' });
    expect(await refused).toBeNull();
  });

  it('distingue le mode fermé, le droit manquant, le refus et la panne', async () => {
    expect(await refuse(api.state(), 404, 'live.closed')).toEqual({ kind: 'closed' });
    expect(await refuse(api.state(), 403, 'live.not_allowed')).toEqual({ kind: 'not_allowed' });
    expect(await refuse(api.state(), 401, 'players.not_authenticated')).toEqual({ kind: 'not_allowed' });
    expect(await refuse(api.board(), 409, 'live.not_playing')).toEqual({ kind: 'refused' });
    expect(await refuse(api.state(), 500)).toEqual({ kind: 'error' });
  });

  it('demande l\'indice du morceau, et dit pourquoi il n\'y en a pas', async () => {
    expect(await refuse(api.hint(3), 409, 'live.hint_locked')).toEqual({ kind: 'locked' });
    expect(await refuse(api.hint(3), 409, 'live.hint_limit_reached')).toEqual({ kind: 'limit' });
    expect(await refuse(api.hint(3), 409, 'live.track_over')).toEqual({ kind: 'error' });
  });

  it('envoie le vote avec le numéro du morceau, sans nouvelle tentative', async () => {
    const call = api.vote(3, 'more');
    const request = http.expectOne('/api/live/votes');
    expect(JSON.parse(request.request.body as string)).toEqual({ stopNumber: 3, vote: 'more' });
    request.flush(body({}), { status: 503, statusText: 'x' });
    expect(await call).toEqual({ kind: 'error' });
    http.verify();
  });

  it('retente une réponse que le serveur a fait échouer, jamais un refus', async () => {
    const submission = { trackId: 3, listenedSeconds: 1, wasExtended: false, artist: 'A', title: null };
    const call = api.answer(submission);
    http.expectOne('/api/live/answers').flush(body({}), { status: 503, statusText: 'x' });
    const retried = await vi.waitFor(() => http.expectOne('/api/live/answers'), { timeout: 3000 });
    retried.flush(body({ code: 'live.track_over', status: 409 }), { status: 409, statusText: 'x' });
    expect(await call).toEqual({ kind: 'refused' });
    http.verify();
  });

  it('une relecture sans réponse est abandonnée au bout de cinq secondes', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
    try {
      const call = api.state();
      await vi.advanceTimersByTimeAsync(STATE_TIMEOUT_MS + 100);
      expect(await call).toEqual({ kind: 'error' });
    } finally {
      vi.useRealTimers();
    }
  });

  describe('le bouton de l\'accueil', () => {
    const nextTry = () => vi.waitFor(() => http.expectOne('/api/live/access'), { timeout: 3000 });
    const fail = async () => (await nextTry()).flush(body({}), { status: 500, statusText: 'x' });

    it('survit à une coupure passagère', async () => {
      const entry = api.access();
      await fail();
      (await nextTry()).flush(body({ open: true, players: 3 }));
      expect(await entry).toEqual({ open: true, players: 3 });
    });

    it('reste caché quand la panne dure', async () => {
      const entry = api.access();
      await fail();
      await fail();
      await fail();
      expect(await entry).toEqual({ open: false, players: 0, friends: [] });
    });
  });

  it('descendre n\'échoue jamais pour le joueur', async () => {
    const leaving = api.leave();
    http.expectOne('/api/live/leave').flush(body({}), { status: 500, statusText: 'x' });
    await flushMicrotasks();
    await expect(leaving).resolves.toBeUndefined();
  });
});

import { TestBed } from '@angular/core/testing';
import { Observable, defer, of, throwError } from 'rxjs';
import { DailyClient, StartSessionResponse, SubmitAnswerResponse, TodayResponse } from '../../api/daily/api.generated';
import { DailyApi } from './daily.api';

const STREAK = {
  status: 'protected', streak: 12, freezes: 1, maxFreezes: 2, freezeEveryDays: 7, nextFreezeInDays: 3, missedDays: 1,
  lostStreak: undefined, lastPlayedDate: '2026-10-06',
};

/** Une erreur comme le client généré la lève pour une réponse `ProblemDetails` : le statut et le code de l'API. */
const problem = (status: number, code: string) => ({ status, code, traceId: 't' });

describe('DailyApi', () => {
  let client: Record<string, ReturnType<typeof vi.fn>>;
  let api: DailyApi;

  beforeEach(() => {
    client = {
      getToday: vi.fn(), startSession: vi.fn(), submitAnswer: vi.fn(), getTodayStats: vi.fn(),
      getArchivePreview: vi.fn(), getDailyHistory: vi.fn(), requestHint: vi.fn(),
    };
    TestBed.configureTestingModule({ providers: [DailyApi, { provide: DailyClient, useValue: client }] });
    api = TestBed.inject(DailyApi);
  });

  afterEach(() => vi.useRealTimers());

  it("lit la série en types du domaine : date en texte, `undefined` devient `null`", async () => {
    const today = { state: 'resumable', tracksCount: 5, completedCount: 2, streak: STREAK, completedGames: 48 } as unknown as TodayResponse;
    client['getToday'].mockReturnValue(of(today));

    const result = await api.today();

    expect(result.state).toBe('resumable');
    expect(result.completedCount).toBe(2);
    expect(result.completedGames).toBe(48);
    expect(result.streak).toEqual({
      status: 'protected', streak: 12, freezes: 1, maxFreezes: 2, freezeEveryDays: 7, nextFreezeInDays: 3, missedDays: 1,
      lostStreak: null, lastPlayedDate: '2026-10-06',
    });
  });

  it("une date reçue comme `Date` (le type que le client annonce) devient le même texte", async () => {
    const date = new Date('2026-10-06T00:00:00Z');
    client['getToday'].mockReturnValue(of({ state: 'can_start', tracksCount: 5, completedCount: 0, streak: { ...STREAK, lastPlayedDate: date } }));

    expect((await api.today()).streak.lastPlayedDate).toBe('2026-10-06');
  });

  describe('start', () => {
    const started = {
      sessionId: 9, tracks: [{ position: 1, previewUrl: 'u1' }], streak: STREAK, isResuming: true, nextPosition: 2,
      completedAnswers: [{ position: 1, artistCorrect: true, titleCorrect: false, score: 425, listenedSeconds: 1, correctArtist: 'A', correctTitle: 'T', deezerTrackId: 3, coverUrl: undefined }],
      currentTrack: { position: 2, listenedSeconds: 2, failedAttempts: 1, artistFound: true, titleFound: false, failedSeconds: 2 },
    } as unknown as StartSessionResponse;

    it('rend la partie en types du domaine, réponses reprises comprises', async () => {
      client['startSession'].mockReturnValue(of(started));

      const outcome = await api.start();

      expect(outcome.kind).toBe('ok');
      if (outcome.kind !== 'ok') return;
      expect(outcome.session.sessionId).toBe(9);
      expect(outcome.session.completedAnswers[0]).toMatchObject({ position: 1, score: 425, coverUrl: null, distribution: [], notFoundCount: 0 });
      expect(outcome.session.currentTrack).toEqual({ position: 2, listenedSeconds: 2, failedAttempts: 1, artistFound: true, titleFound: false, failedSeconds: 2, hint: null });
    });

    it.each([
      ['daily.already_played', { kind: 'already_played', abandoned: false }],
      ['daily.abandoned', { kind: 'already_played', abandoned: true }],
      ['daily.no_challenge', { kind: 'no_challenge' }],
      ['daily.admin_forced_tracks', { kind: 'admin_locked' }],
      ['common.unexpected', { kind: 'error' }],
    ])('un refus %s est une issue du jeu, pas une erreur', async (code, expected) => {
      client['startSession'].mockReturnValue(throwError(() => problem(409, code)));

      expect(await api.start()).toEqual(expected);
    });
  });

  describe('submitAnswer', () => {
    const response = {
      artistCorrect: true, titleCorrect: true, score: 850, correctArtist: 'A', correctTitle: 'T', deezerTrackId: 5, coverUrl: 'c',
      listenedSeconds: 1, averageSecondsWhenCorrect: undefined, guessTimeDistribution: [{ durationSeconds: 1, count: 2 }],
      notFoundCount: 3, completed: false,
    } as SubmitAnswerResponse;
    const answer = { position: 2, listenedSeconds: 1, wasExtended: false, artist: null, title: 'T' };

    it('envoie la réponse par position et rend la révélation', async () => {
      client['submitAnswer'].mockReturnValue(of(response));

      const result = await api.submitAnswer(11, answer);

      expect(client['submitAnswer']).toHaveBeenCalledWith(11, { position: 2, listenedSeconds: 1, wasExtended: false, artist: undefined, title: 'T' });
      expect(result).toMatchObject({ kind: 'answered', answered: { position: 2, score: 850, averageSecondsWhenCorrect: null, distribution: [{ durationSeconds: 1, count: 2 }] } });
    });

    it('une seconde tentative offerte ne rend que ce qui est juste, aucune révélation', async () => {
      client['submitAnswer'].mockReturnValue(of({ ...response, retry: true, artistCorrect: true, titleCorrect: false }));

      expect(await api.submitAnswer(11, answer)).toEqual({ kind: 'retry', artistFound: true, titleFound: false });
    });

    /** Un envoi à froid : chaque souscription (donc chaque essai) rend la réponse suivante de la liste, la dernière à répétition. */
    const attempts = (...outcomes: (() => Observable<SubmitAnswerResponse>)[]) => {
      const state = { count: 0 };
      client['submitAnswer'].mockReturnValue(defer(() => outcomes[Math.min(state.count++, outcomes.length - 1)]()));
      return state;
    };

    it("réessaie une coupure réseau, puis une erreur serveur, avant d'abandonner (piège 32)", async () => {
      vi.useFakeTimers();
      const sent = attempts(() => throwError(() => ({ status: 0 })), () => throwError(() => ({ status: 503 })), () => of(response));

      const pending = api.submitAnswer(11, answer);
      await vi.advanceTimersByTimeAsync(2100);

      expect(await pending).toMatchObject({ kind: 'answered', answered: { score: 850 } });
      expect(sent.count).toBe(3);
    });

    it('abandonne après deux réessais', async () => {
      vi.useFakeTimers();
      const sent = attempts(() => throwError(() => ({ status: 500 })));

      const pending = api.submitAnswer(11, answer).catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(2100);

      expect(await pending).toEqual({ status: 500 });
      expect(sent.count).toBe(3);
    });

    it('ne réessaie jamais un refus applicatif (409, 400)', async () => {
      const sent = attempts(() => throwError(() => problem(409, 'daily.already_answered')));

      await expect(api.submitAnswer(11, answer)).rejects.toMatchObject({ status: 409 });
      expect(sent.count).toBe(1);
    });
  });

  it('les statistiques du jour rendent des nombres et des `null`, pas des `undefined`', async () => {
    client['getTodayStats'].mockReturnValue(of({
      yourScore: undefined, medianScore: 1200, totalPlayers: 4, currentStreak: 2, tracks: [], freezesUsed: 1, freezeMilestone: true,
      minScore: undefined, maxScore: undefined, maxPossibleScore: 5000, scoreDistribution: [{ minScore: 0, maxScore: 500, count: 2 }], betterThanPercent: undefined,
    }));

    const stats = await api.stats();

    expect(stats).toMatchObject({ yourScore: null, minScore: null, betterThanPercent: null, freezeMilestone: true, medianScore: 1200 });
    expect(stats.scoreDistribution).toEqual([{ minScore: 0, maxScore: 500, count: 2 }]);
  });

  it("un morceau révélé garde son année, `null` quand elle est inconnue", async () => {
    const track = { position: 1, artist: 'A', title: 'T', deezerTrackId: 3, guessTimeDistribution: [], notFoundCount: 0 };
    client['getTodayStats'].mockReturnValue(of({
      yourScore: 850, medianScore: 850, totalPlayers: 1, currentStreak: 1, freezesUsed: 0, freezeMilestone: false,
      maxPossibleScore: 1700, scoreDistribution: [], tracks: [{ ...track, releaseYear: 1983 }, { ...track, position: 2 }],
    }));

    expect((await api.stats()).tracks.map(t => t.releaseYear)).toEqual([1983, null]);
  });

  it("l'historique du joueur : des nombres et des `null`, ou `null` sans partie finie", async () => {
    const base = {
      yourScore: 3200, medianScore: 1200, totalPlayers: 1, currentStreak: 2, tracks: [], freezesUsed: 0, freezeMilestone: false,
      minScore: 3200, maxScore: 3200, maxPossibleScore: 5000, scoreDistribution: [], betterThanPercent: undefined,
    };
    client['getTodayStats'].mockReturnValueOnce(of({
      ...base, history: {
        fastestSeconds: 1, fastestFoundPercent: undefined, previousGames: 0, previousBestScore: undefined, previousAverageScore: undefined,
      },
    }));
    client['getTodayStats'].mockReturnValueOnce(of(base));

    expect((await api.stats()).history).toEqual({
      fastestSeconds: 1, fastestFoundPercent: null, previousGames: 0, previousBestScore: null, previousAverageScore: null,
    });
    expect((await api.stats()).history).toBeNull();
  });

  it("l'extrait d'un jour passé : son adresse, `null` sans extrait", async () => {
    client['getArchivePreview'].mockReturnValueOnce(of({ previewUrl: 'https://preview/2.mp3' })).mockReturnValueOnce(of({}));

    expect(await api.archivePreviewUrl('2026-10-21', 2)).toBe('https://preview/2.mp3');
    expect(client['getArchivePreview']).toHaveBeenCalledWith('2026-10-21', 2);
    expect(await api.archivePreviewUrl('2026-10-21', 3)).toBeNull();
  });

  it("l'historique : le calendrier d'un mois en types du domaine, le mois en cours sans mois demandé", async () => {
    client['getDailyHistory'].mockReturnValue(of({
      month: '2026-11', previousMonth: '2026-10', nextMonth: undefined, playedCount: 58, averageScore: 2050, bestScore: 3100, games: [],
      days: [{ date: '2026-11-10', state: 'played', score: 2140, maxPossibleScore: 5000 }, { date: '2026-11-11', state: 'missed', score: undefined, maxPossibleScore: 5000 }],
      monthPlayedCount: 1, monthPublishedCount: 2, monthAverageScore: 2140, monthBestScore: 2140,
    }));

    const history = await api.history(null);

    expect(client['getDailyHistory']).toHaveBeenCalledWith(undefined);
    expect(history).toEqual({
      month: '2026-11', previousMonth: '2026-10', nextMonth: null,
      days: [{ date: '2026-11-10', state: 'played', score: 2140, maxPossibleScore: 5000 }, { date: '2026-11-11', state: 'missed', score: null, maxPossibleScore: 5000 }],
      monthPlayedCount: 1, monthPublishedCount: 2, monthAverageScore: 2140, monthBestScore: 2140,
    });
  });

  it("l'historique d'un navigateur inconnu du serveur (401) est vide, pas une erreur", async () => {
    client['getDailyHistory'].mockReturnValue(throwError(() => problem(401, 'common.unauthorized')));

    const history = await api.history('2026-11');

    expect(history.monthPlayedCount).toBe(0);
    expect(history.days).toEqual([]);
    expect(history.month).toBe('2026-11');
  });

  it("une autre erreur de l'historique remonte", async () => {
    client['getDailyHistory'].mockReturnValue(throwError(() => problem(500, 'common.unexpected')));

    await expect(api.history(null)).rejects.toMatchObject({ status: 500, code: 'common.unexpected' });
  });

  describe('indices', () => {
    it("rend l'indice et le stock en types du domaine", async () => {
      client['requestHint'].mockReturnValue(of({
        level: 4, hintsRemaining: 1,
        facts: [{ kind: 'decade', value: '1990' }, { kind: 'artist_initials', value: 'D. P.' }, { kind: 'title_initials', value: 'G. L.' }],
      }));

      const outcome = await api.requestHint(11, 2);

      expect(client['requestHint']).toHaveBeenCalledWith(11, { position: 2 });
      expect(outcome).toEqual({
        kind: 'ok', hintsRemaining: 1,
        hint: { level: 4, facts: [{ kind: 'decade', value: '1990' }, { kind: 'artist_initials', value: 'D. P.' }, { kind: 'title_initials', value: 'G. L.' }] },
      });
    });

    it.each([
      ['daily.hint_locked', 'locked'],
      ['daily.hint_limit_reached', 'limit'],
      ['daily.track_lock_not_released', 'error'],
    ])('le refus %s est une issue (%s), pas une exception', async (code, kind) => {
      client['requestHint'].mockReturnValue(throwError(() => problem(409, code)));

      expect(await api.requestHint(11, 1)).toEqual({ kind });
    });

    it("la reprise rend l'indice déjà pris et le stock restant", async () => {
      client['startSession'].mockReturnValue(of({
        sessionId: 11, tracks: [], streak: STREAK, isResuming: true, nextPosition: 1, completedAnswers: [], hintsRemaining: 1,
        currentTrack: {
          position: 1, listenedSeconds: 3, failedAttempts: 0,
          hint: { level: 2, hintsRemaining: 1, facts: [{ kind: 'artist_initials', value: 'D. P.' }] },
        },
      } as unknown as StartSessionResponse));

      const outcome = await api.start();

      expect(outcome.kind).toBe('ok');
      if (outcome.kind !== 'ok') return;
      expect(outcome.session.hintsRemaining).toBe(1);
      expect(outcome.session.currentTrack?.hint).toEqual({ level: 2, facts: [{ kind: 'artist_initials', value: 'D. P.' }] });
    });
  });
});

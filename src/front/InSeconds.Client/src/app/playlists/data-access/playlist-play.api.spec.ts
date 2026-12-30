import { TestBed } from '@angular/core/testing';
import { defer, of, throwError } from 'rxjs';
import { PlaylistsClient } from '../../api/playlists/api.generated';
import { PlaylistPlayApi } from './playlist-play.api';

const METHODS = ['getPlaylistChallenge', 'startPlaylistSession', 'abandonPlaylistSession', 'updatePlaylistListening', 'requestPlaylistHint', 'submitPlaylistAnswer'] as const;

const refused = (code: string, status = 422) => throwError(() => ({ status, code, traceId: 't' }));

describe('PlaylistPlayApi', () => {
  let client: Record<(typeof METHODS)[number], ReturnType<typeof vi.fn>>;
  let api: PlaylistPlayApi;

  beforeEach(() => {
    client = Object.fromEntries(METHODS.map(name => [name, vi.fn()])) as typeof client;
    TestBed.configureTestingModule({ providers: [PlaylistPlayApi, { provide: PlaylistsClient, useValue: client }] });
    api = TestBed.inject(PlaylistPlayApi);
  });

  const view = {
    code: 'abc', playlistTitle: 'Rock', trackCount: 5, allowedDurationsSeconds: [0.5, 1], durationScores: [{ seconds: 0.5, score: 100 }],
    retryScorePercent: 50, hintsPerChallenge: 1, hintUnlockSeconds: 1,
  };
  const answer = {
    artistCorrect: true, titleCorrect: false, score: 50, listenedSeconds: 1, correctArtist: 'A', correctTitle: 'T', deezerTrackId: 9,
  };

  it('lit le défi : absents en null', async () => {
    client.getPlaylistChallenge.mockReturnValue(of(view));

    expect(await api.view('abc')).toEqual({
      kind: 'ok',
      challenge: {
        code: 'abc', title: 'Rock', coverUrl: null, trackCount: 5, creatorScore: null, creatorPseudo: null, groupChallenge: null,
        settings: { allowedDurationsSeconds: [0.5, 1], durationScores: [{ seconds: 0.5, score: 100 }], retryScorePercent: 50, hintsPerChallenge: 1, hintUnlockSeconds: 1 },
      },
    });
  });

  it('lit un défi de groupe, avec ou sans classement', async () => {
    const group = { groupName: 'G', memberCount: 3, playedCount: 1 };
    client.getPlaylistChallenge
      .mockReturnValueOnce(of({ ...view, groupChallenge: group }))
      .mockReturnValueOnce(of({ ...view, groupChallenge: { ...group, ranking: [{ pseudo: 'p', score: 10, rank: 1, isMe: true }] } }));

    const without = await api.view('abc');
    const ranked = await api.view('abc');

    expect(without.kind === 'ok' && without.challenge.groupChallenge).toEqual({ ...group, ranking: null });
    expect(ranked.kind === 'ok' && ranked.challenge.groupChallenge?.ranking).toEqual([{ pseudo: 'p', score: 10, rank: 1, isMe: true }]);
  });

  it('distingue un lien introuvable d\'une panne', async () => {
    client.getPlaylistChallenge.mockReturnValueOnce(refused('playlists.challenge_not_found', 404)).mockReturnValueOnce(refused('common.unexpected', 500));

    expect(await api.view('abc')).toEqual({ kind: 'not_found' });
    expect(await api.view('abc')).toEqual({ kind: 'error' });
  });

  it.each([
    ['playlists.challenge_not_found', 'not_found'],
    ['playlists.deezer_unavailable', 'deezer_unavailable'],
    ['common.too_many_requests', 'too_many_requests'],
    ['common.unexpected', 'error'],
  ])('démarrer : %s donne %s', async (code, kind) => {
    client.startPlaylistSession.mockReturnValue(refused(code));

    expect(await api.start('abc')).toEqual({ kind });
  });

  it('reprend une partie : réponses, morceau en cours et indice', async () => {
    client.startPlaylistSession.mockReturnValue(of({
      sessionId: 4, tracks: [{ position: 1, previewUrl: 'u' }], isCompleted: false, nextPosition: 2, completedAnswers: [{ ...answer, position: 1 }],
      currentTrack: { position: 2, listenedSeconds: 1, hint: { level: 1, facts: [{ kind: 'year', value: '1999' }] } },
      hintsRemaining: 0, canRedraw: true, progress: {},
    }));

    const outcome = await api.start('abc');

    expect(outcome.kind === 'ok' && outcome.play).toEqual({
      sessionId: 4, tracks: [{ position: 1, previewUrl: 'u' }], isCompleted: false, nextPosition: 2, answers: [{ ...answer, position: 1, coverUrl: null }],
      currentTrack: { position: 2, listenedSeconds: 1, failedAttempts: 0, artistFound: false, titleFound: false, failedSeconds: null, hint: { level: 1, facts: [{ kind: 'year', value: '1999' }] } },
      hintsRemaining: 0, canRedraw: true, standing: null, progress: { previousBest: null },
    });
  });

  it('démarre une partie neuve : ni morceau en cours ni progression', async () => {
    client.startPlaylistSession.mockReturnValue(of({
      sessionId: 4, tracks: [], isCompleted: true, nextPosition: 1, completedAnswers: [], hintsRemaining: 1, canRedraw: false, standing: { rank: 1, total: 2 },
    }));

    const outcome = await api.start('abc');

    expect(outcome.kind === 'ok' && outcome.play).toMatchObject({ currentTrack: null, progress: null, standing: { rank: 1, total: 2 } });
  });

  it('abandonner rend faux quand le serveur refuse', async () => {
    client.abandonPlaylistSession.mockReturnValueOnce(of(undefined)).mockReturnValueOnce(refused('playlists.session_over', 409));

    expect(await api.abandon(4)).toBe(true);
    expect(await api.abandon(4)).toBe(false);
  });

  it('envoie le palier écouté', async () => {
    client.updatePlaylistListening.mockReturnValue(of(undefined));

    await api.updateListening(4, 2, 3);

    expect(client.updatePlaylistListening).toHaveBeenCalledWith(4, { position: 2, listenedSeconds: 3 });
  });

  it('prend un indice, ou dit pourquoi il est refusé', async () => {
    client.requestPlaylistHint
      .mockReturnValueOnce(of({ level: 2, facts: [], hintsRemaining: 0 }))
      .mockReturnValueOnce(refused('playlists.hint_locked'))
      .mockReturnValueOnce(refused('playlists.hint_limit_reached'))
      .mockReturnValueOnce(refused('common.unexpected', 500));

    expect(await api.requestHint(4, 1)).toEqual({ kind: 'ok', hint: { level: 2, facts: [] }, hintsRemaining: 0 });
    expect(await api.requestHint(4, 1)).toEqual({ kind: 'locked' });
    expect(await api.requestHint(4, 1)).toEqual({ kind: 'limit' });
    expect(await api.requestHint(4, 1)).toEqual({ kind: 'error' });
  });

  const submission = { trackId: 2, listenedSeconds: 1, artist: 'A', title: null, wasExtended: false };

  it('rend le morceau corrigé avec le rang, ou une seconde tentative', async () => {
    client.submitPlaylistAnswer
      .mockReturnValueOnce(of({ ...answer, retry: false, standing: { rank: 2, total: 5 } }))
      .mockReturnValueOnce(of({ ...answer, retry: true }));

    expect(await api.submitAnswer(4, submission)).toEqual({ kind: 'answered', answered: { ...answer, position: 2, coverUrl: null }, standing: { rank: 2, total: 5 } });
    expect(client.submitPlaylistAnswer).toHaveBeenCalledWith(4, { position: 2, listenedSeconds: 1, artist: 'A', title: undefined });
    expect(await api.submitAnswer(4, submission)).toEqual({ kind: 'retry', artistFound: true, titleFound: false });
  });

  describe('renvoi d\'une réponse (piège 32)', () => {
    afterEach(() => vi.useRealTimers());

    function failing(status: number, failures: number): () => number {
      let attempts = 0;
      client.submitPlaylistAnswer.mockReturnValue(defer(() => (++attempts <= failures ? refused('common.unexpected', status) : of({ ...answer, retry: true }))));
      return () => attempts;
    }

    it('retente une coupure ou une erreur serveur, deux fois au plus', async () => {
      vi.useFakeTimers();
      const attempts = failing(503, 2);

      const outcome = api.submitAnswer(4, submission);
      await vi.advanceTimersByTimeAsync(2000);

      expect((await outcome).kind).toBe('retry');
      expect(attempts()).toBe(3);
    });

    it('abandonne après la seconde tentative de renvoi', async () => {
      vi.useFakeTimers();
      const attempts = failing(0, 99);

      const outcome = expect(api.submitAnswer(4, submission)).rejects.toMatchObject({ status: 0 });
      await vi.advanceTimersByTimeAsync(2000);

      await outcome;
      expect(attempts()).toBe(3);
    });

    it('ne retente pas un refus de l\'application', async () => {
      const attempts = failing(409, 99);

      await expect(api.submitAnswer(4, submission)).rejects.toMatchObject({ status: 409 });
      expect(attempts()).toBe(1);
    });
  });
});

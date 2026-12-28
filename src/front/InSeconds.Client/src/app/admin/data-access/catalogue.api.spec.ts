import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { CatalogueClient } from '../../api/catalogue/api.generated';
import { CatalogueApi } from './catalogue.api';

describe('CatalogueApi : extrait et versions d\'un morceau', () => {
  const sought = { artist: 'Queen', title: 'Under Pressure', deezerTrackId: 3098519 };
  const results = [
    { deezerTrackId: 4091932171, artist: 'Queen', title: 'Under Pressure (feat. David Bowie)', previewUrl: 'https://preview/a.mp3' },
    { deezerTrackId: 4092342311, artist: 'Queen', title: 'Under Pressure (Live)', previewUrl: undefined },
    { deezerTrackId: 3098519, artist: 'Queen', title: 'Under Pressure', previewUrl: 'https://preview/own.mp3' },
  ];
  const client = {
    searchDeezer: vi.fn(() => of(results)),
    updateTrack: vi.fn(() => of({})),
    clearTheme: vi.fn(() => of({ removed: 7 })),
    sendTrackToVote: vi.fn(() => of({ created: true })),
    getContributor: vi.fn(),
    listTracks: vi.fn(() => of([
      { id: 1, deezerTrackId: 10, artist: 'A', title: 'T', previewStatus: 'available', usages: [], genres: [], feedback: { more: 3, less: 1 }, heard: { answers: 4, found: 1, listenedSeconds: 9.5 } },
      { id: 2, deezerTrackId: 20, artist: 'B', title: 'U', previewStatus: 'available', usages: [], genres: [] },
    ])),
  };
  let api: CatalogueApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [CatalogueApi, { provide: CatalogueClient, useValue: client }] });
    api = TestBed.inject(CatalogueApi);
  });

  it('écoute l\'extrait du résultat qui a le même identifiant Deezer', async () => {
    expect(await api.findPreviewUrl(sought)).toBe('https://preview/own.mp3');
    expect(client.searchDeezer).toHaveBeenCalledWith('Queen Under Pressure');
  });

  it('ne se rabat jamais sur un autre résultat : sans son identifiant dans la recherche, pas d\'extrait', async () => {
    expect(await api.findPreviewUrl({ ...sought, deezerTrackId: 999 })).toBeNull();
  });

  it('ne rend pas d\'extrait quand le résultat de même identifiant n\'en a pas', async () => {
    expect(await api.findPreviewUrl({ ...sought, deezerTrackId: 4092342311 })).toBeNull();
  });

  it('propose les autres versions qui ont un extrait, sans le morceau lui-même', async () => {
    const found = await api.findReplacements(sought);

    expect(found.map(r => r.deezerTrackId)).toEqual([4091932171]);
  });

  it('remplace la source du morceau par l\'identifiant choisi', async () => {
    await api.replaceSource(645, 4091932171);

    expect(client.updateTrack).toHaveBeenCalledWith(645, { deezerTrackId: 4091932171 });
  });

  it('lit les votes du Live d\'un morceau, `null` sans vote', async () => {
    expect((await api.listTracks()).map(t => t.feedback)).toEqual([{ more: 3, less: 1 }, null]);
  });

  it('lit ce que donne un morceau au Live, `null` si personne ne l\'y a entendu', async () => {
    expect((await api.listTracks()).map(t => t.heard)).toEqual([{ answers: 4, found: 1, listenedSeconds: 9.5 }, null]);
  });

  it('vide un thème en une requête et rend le nombre de liens retirés', async () => {
    expect(await api.clearTheme(3)).toBe(7);
    expect(client.clearTheme).toHaveBeenCalledWith(3);
  });

  it('envoie un morceau Deezer au vote et dit si le sas l\'a créé', async () => {
    expect(await api.sendTrackToVote(42)).toEqual({ created: true });
    expect(client.sendTrackToVote).toHaveBeenCalledWith({ deezerTrackId: 42 });
  });

  it('lit les votes donnés d\'un contributeur : choix et décision normalisés', async () => {
    client.getContributor.mockReturnValue(of({
      playerId: 'p1', proposed: 0, pending: 0, added: 0, dismissed: 0, recent: [], voted: 2,
      recentVotes: [
        { deezerTrackId: 1, artist: 'A', title: 'T1', choice: 'yes', votedAt: '2026-12-01T10:00:00Z', outcome: 'pending', decidedAt: undefined },
        { deezerTrackId: 2, artist: 'B', title: 'T2', choice: 'autre', votedAt: '2026-12-02T10:00:00Z', outcome: 'added', decidedAt: '2026-12-03T10:00:00Z' },
      ],
    }));

    const contributor = await api.getContributor('p1');

    expect(contributor.voted).toBe(2);
    expect(contributor.votes.map(v => [v.deezerTrackId, v.choice, v.outcome])).toEqual([[1, 'yes', 'pending'], [2, 'unknown', 'added']]);
    expect(contributor.votes[0].decidedAt).toBeNull();
  });
});

describe('CatalogueApi : vidéos YouTube du sas', () => {
  const item = {
    candidateId: 7, videoId: 'abc', title: 'Clip', channel: 'Chaîne', views: 1234567, durationSeconds: 215, publishedAt: new Date('2020-01-01'),
    embeddable: true, readAt: new Date('2026-12-10T14:05:00Z'), stale: false,
  };
  const client = {
    listCandidateVideos: vi.fn(),
    previewVideo: vi.fn(),
    setCandidateVideo: vi.fn(),
    removeCandidateVideo: vi.fn(),
    findClips: vi.fn(),
    getSources: vi.fn(),
    listCandidates: vi.fn(),
  };
  let api: CatalogueApi;

  beforeEach(() => {
    vi.resetAllMocks();
    TestBed.configureTestingModule({ providers: [CatalogueApi, { provide: CatalogueClient, useValue: client }] });
    api = TestBed.inject(CatalogueApi);
  });

  it('lit les vidéos : null reste null, la date de lecture est une date', async () => {
    client.listCandidateVideos.mockReturnValue(of({
      configured: true, unavailable: false, items: [item, { ...item, candidateId: 8, views: undefined, durationSeconds: undefined, stale: true }],
    }));

    const videos = await api.listVideos();

    expect(videos.configured).toBe(true);
    expect(videos.unavailable).toBe(false);
    expect(videos.items[0]).toEqual({
      candidateId: 7, video: { videoId: 'abc', title: 'Clip', channel: 'Chaîne', views: 1234567, durationSeconds: 215, embeddable: true, readAt: item.readAt, stale: false },
    });
    expect(videos.items[1].video.views).toBeNull();
    expect(videos.items[1].video.durationSeconds).toBeNull();
    expect(videos.items[1].video.stale).toBe(true);
  });

  it('prévisualise un lien collé sans rien enregistrer', async () => {
    client.previewVideo.mockReturnValue(of({ videoId: 'abc', title: 'Clip', channel: 'C', views: undefined, durationSeconds: 60, embeddable: false, readAt: item.readAt }));

    const outcome = await api.previewVideo('https://youtu.be/abc');

    expect(client.previewVideo).toHaveBeenCalledWith({ value: 'https://youtu.be/abc' });
    expect(outcome).toEqual({ ok: true, value: { videoId: 'abc', title: 'Clip', channel: 'C', views: null, durationSeconds: 60, embeddable: false, readAt: item.readAt, stale: false } });
  });

  it.each([
    ['catalogue.youtube_invalid_link', 400, 'invalidLink'],
    ['catalogue.youtube_video_not_found', 404, 'notFound'],
    ['catalogue.youtube_unavailable', 503, 'unavailable'],
    ['catalogue.youtube_quota_exceeded', 503, 'quotaExceeded'],
    ['catalogue.youtube_not_configured', 503, 'notConfigured'],
  ])('traduit le refus %s en issue typée, sans lever', async (code, status, refusal) => {
    client.previewVideo.mockReturnValue(throwError(() => ({ status, code, traceId: 't' })));
    client.setCandidateVideo.mockReturnValue(throwError(() => ({ isApiException: true, status, response: JSON.stringify({ code, traceId: 't' }) })));

    expect(await api.previewVideo('x')).toEqual({ ok: false, refusal });
    expect(await api.setVideo(7, 'x')).toEqual({ ok: false, refusal });
  });

  it('relance une erreur qui n\'est pas un refus attendu', async () => {
    const boom = { status: 500, code: 'common.unexpected', traceId: 't' };
    client.previewVideo.mockReturnValue(throwError(() => boom));

    await expect(api.previewVideo('x')).rejects.toBe(boom);
  });

  it('enregistre le lien d\'un candidat et rend sa vidéo', async () => {
    client.setCandidateVideo.mockReturnValue(of(item));

    const outcome = await api.setVideo(7, 'abc');

    expect(client.setCandidateVideo).toHaveBeenCalledWith(7, { value: 'abc' });
    expect(outcome.ok && outcome.value.videoId).toBe('abc');
  });

  it('retire la vidéo d\'un candidat', async () => {
    client.removeCandidateVideo.mockReturnValue(of(undefined));

    await api.removeVideo(7);

    expect(client.removeCandidateVideo).toHaveBeenCalledWith(7);
  });

  it('lance la recherche de clips et rend le compte, ou le refus quota fermé', async () => {
    client.findClips.mockReturnValueOnce(of({ count: 12 }));
    expect(await api.findClips()).toEqual({ ok: true, value: 12 });

    client.findClips.mockReturnValueOnce(throwError(() => ({ status: 503, code: 'catalogue.youtube_quota_exceeded', traceId: 't' })));
    expect(await api.findClips()).toEqual({ ok: false, refusal: 'quotaExceeded' });

    client.findClips.mockReturnValueOnce(throwError(() => ({ status: 503, code: 'catalogue.youtube_not_configured', traceId: 't' })));
    expect(await api.findClips()).toEqual({ ok: false, refusal: 'notConfigured' });
  });

  it('lit le statut YouTube des Sources', async () => {
    client.getSources.mockReturnValue(of({
      enabled: false, perRun: 20, maxPlaylists: 10, candidatesWithoutFans: 0, playlists: [], pool: { total: 0, bands: [] },
      youtube: { configured: true, enabled: true, findClipsEnabled: false, searchesToday: 42, pendingCount: 9 },
      musicBrainz: { enabled: true, poolTotal: 0, poolChecked: 0, candidatesTotal: 0, candidatesChecked: 0, lastCheckedAt: undefined, lastCheckedCount: 0, waiting: [] },
    }));

    expect((await api.getSources()).youtube).toEqual({ configured: true, enabled: true, findClipsEnabled: false, searchesToday: 42, pendingCount: 9 });
  });

  it('rend un vrai Date pour le dernier passage d\'une playlist, même quand le JSON le livre en texte', async () => {
    client.getSources.mockReturnValue(of({
      enabled: true, perRun: 20, maxPlaylists: 10, candidatesWithoutFans: 0, pool: { total: 0, bands: [] },
      youtube: { configured: false, enabled: false, findClipsEnabled: false, searchesToday: 0, pendingCount: 0 },
      musicBrainz: { enabled: true, poolTotal: 0, poolChecked: 0, candidatesTotal: 0, candidatesChecked: 0, lastCheckedAt: undefined, lastCheckedCount: 0, waiting: [] },
      playlists: [
        { playlistId: 1, title: 'Lue', trackCount: 10, lastReadAt: '2026-12-15T09:00:10Z', lastAdded: 4 },
        { playlistId: 2, title: 'Jamais lue', trackCount: 5, lastReadAt: undefined, lastAdded: undefined },
        { playlistId: 3, title: 'Déjà un Date', trackCount: 5, lastReadAt: new Date('2026-12-08T09:00:00Z'), lastAdded: 1 },
        { playlistId: 4, title: 'Date illisible', trackCount: 5, lastReadAt: 'pas une date', lastAdded: 1 },
      ],
    }));

    const [read, never, already, unreadable] = (await api.getSources()).playlists;

    expect(read.lastReadAt).toBeInstanceOf(Date);
    expect(read.lastReadAt!.toISOString()).toBe('2026-12-15T09:00:10.000Z');
    expect(never.lastReadAt).toBeNull();
    expect(already.lastReadAt!.toISOString()).toBe('2026-12-08T09:00:00.000Z');
    // Un texte illisible ne doit jamais donner un `Invalid Date` : il ferait planter le rendu de l'écran.
    expect(unreadable.lastReadAt).toBeNull();
  });

  it('lit l\'état et l\'identifiant de la vidéo d\'un candidat, null sinon', async () => {
    const base = { id: 1, deezerTrackId: 1, status: 'ready', previewStatus: 'available', inCatalogue: false, isDismissed: false, isAdding: false, source: 'manual' };
    client.listCandidates.mockReturnValue(of([
      { ...base, youtubeVideoId: 'abc', youtubeState: 'found' },
      { ...base, id: 2, youtubeState: 'bizarre' },
      { ...base, id: 3 },
    ]));

    const list = await api.listCandidates();

    expect(list.map(c => [c.youtubeVideoId, c.youtubeState])).toEqual([['abc', 'found'], [null, null], [null, null]]);
  });

  it('lit la fiche MusicBrainz d\'un candidat, null sans fiche', async () => {
    const base = { id: 1, deezerTrackId: 1, status: 'ready', previewStatus: 'available', inCatalogue: false, isDismissed: false, isAdding: false, source: 'manual' };
    client.listCandidates.mockReturnValue(of([
      { ...base, musicBrainz: { recordingId: 'abc', year: 2001, country: 'US', isCover: true, isLive: false } },
      { ...base, id: 2, musicBrainz: { recordingId: 'def', year: undefined, country: undefined, isCover: false, isLive: true } },
      { ...base, id: 3 },
    ]));

    const list = await api.listCandidates();

    expect(list.map(c => c.musicBrainz)).toEqual([
      { recordingId: 'abc', year: 2001, country: 'US', isCover: true, isLive: false },
      { recordingId: 'def', year: null, country: null, isCover: false, isLive: true },
      null,
    ]);
  });
});

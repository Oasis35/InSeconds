import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { PlaylistsClient } from '../../api/playlists/api.generated';
import { PlaylistsApi } from './playlists.api';

const METHODS = [
  'createPlaylistChallenge', 'startPlaylistImport', 'getPlaylistImports', 'deletePlaylistImport', 'preparePlaylist', 'createHandMadePlaylistChallenge',
  'getHandMadePool', 'editHandMadePool', 'getPlaylistDeletionImpact', 'deletePlaylist', 'getPlaylistGroupChallenges', 'getPlaylistCreatorGroups',
  'openPlaylistGroupChallenge', 'getPlaylistGroupChallengeDetail', 'endPlaylistGroupChallenge', 'redrawPlaylistChallenge', 'getMyPlaylists',
  'getUnavailablePlaylistTracks', 'searchPlaylistTracks', 'searchHandMadeTracks', 'addPlaylistTrack', 'reportPlaylistProblem',
] as const;

const refused = (code: string, status = 422) => throwError(() => ({ status, code, traceId: 't' }));

describe('PlaylistsApi', () => {
  let client: Record<(typeof METHODS)[number], ReturnType<typeof vi.fn>>;
  let api: PlaylistsApi;

  beforeEach(() => {
    client = Object.fromEntries(METHODS.map(name => [name, vi.fn()])) as typeof client;
    TestBed.configureTestingModule({ providers: [PlaylistsApi, { provide: PlaylistsClient, useValue: client }] });
    api = TestBed.inject(PlaylistsApi);
  });

  const challenge = { code: 'abc', playlistTitle: 'Rock', playlistCoverUrl: undefined, playableTracks: 40, seenTracks: 0, smallPlaylist: false, truncatedFrom: undefined, truncatedAt: undefined };
  const created = { code: 'abc', title: 'Rock', coverUrl: null, playableTracks: 40, seenTracks: 0, smallPlaylist: false, truncatedFrom: null, truncatedAt: null };

  it('crée un défi et un nouveau tirage, le texte collé débarrassé de ses blancs', async () => {
    client.createPlaylistChallenge.mockReturnValue(of(challenge));
    client.redrawPlaylistChallenge.mockReturnValue(of(challenge));

    expect(await api.create('  123  ')).toEqual({ kind: 'ok', challenge: created });
    expect(client.createPlaylistChallenge).toHaveBeenCalledWith({ playlist: '123' });
    expect(await api.redraw('abc')).toEqual({ kind: 'ok', challenge: created });
    expect(client.redrawPlaylistChallenge).toHaveBeenCalledWith('abc');
  });

  it('un refus connu est une issue ; un code inconnu ou d\'un autre module est une erreur', async () => {
    client.createPlaylistChallenge
      .mockReturnValueOnce(refused('playlists.not_enough_tracks'))
      .mockReturnValueOnce(refused('common.too_many_requests', 429))
      .mockReturnValueOnce(refused('playlists.nouveau_code'))
      .mockReturnValueOnce(refused('daily.not_enough_tracks'));

    expect(await api.create('1')).toEqual({ kind: 'not_enough_tracks' });
    expect(await api.create('1')).toEqual({ kind: 'too_many_requests' });
    expect(await api.create('1')).toEqual({ kind: 'error' });
    expect(await api.create('1')).toEqual({ kind: 'error' });
  });

  it.each(['apple_music_unavailable', 'apple_music_closed', 'apple_music_library_link', 'preparation_needed'])('Apple Music : le refus %s se dit, à la création comme à la mise en file', async code => {
    client.createPlaylistChallenge.mockReturnValueOnce(refused(`playlists.${code}`));
    client.startPlaylistImport.mockReturnValueOnce(refused(`playlists.${code}`));

    expect(await api.create('x')).toEqual({ kind: code });
    expect(await api.startImport('x')).toEqual({ kind: code });
  });

  it('un tirage dont la liste n\'est plus gardée remet la playlist en préparation, par le code du défi', async () => {
    client.redrawPlaylistChallenge.mockReturnValue(refused('playlists.preparation_needed', 409));
    client.startPlaylistImport.mockReturnValueOnce(of({})).mockReturnValueOnce(refused('playlists.apple_music_closed', 409)).mockReturnValueOnce(refused('common.unexpected', 500));

    expect(await api.redraw('ABCD2345')).toEqual({ kind: 'queued' });
    expect(client.startPlaylistImport).toHaveBeenCalledWith({ code: 'ABCD2345' });
    expect(await api.redraw('ABCD2345')).toEqual({ kind: 'apple_music_closed' });
    expect(await api.redraw('ABCD2345')).toEqual({ kind: 'error' });
  });

  it.each([
    ['startPlaylistImport', () => api.startImport(' x ')],
    ['editHandMadePool', () => api.editHandMadePool('abc', 'N', [1])],
    ['deletePlaylist', () => api.deletePlaylist('abc')],
    ['openPlaylistGroupChallenge', () => api.challengeGroup('abc', 2)],
    ['endPlaylistGroupChallenge', () => api.endGroupChallenge('abc', 2)],
  ] as const)('%s : réussite, refus connu, erreur', async (method, call) => {
    client[method].mockReturnValueOnce(of(undefined)).mockReturnValueOnce(refused('playlists.challenge_not_found', 404)).mockReturnValueOnce(refused('common.unexpected', 500));

    expect(await call()).toEqual({ kind: 'ok' });
    expect(await call()).toEqual({ kind: 'challenge_not_found' });
    expect(await call()).toEqual({ kind: 'error' });
  });

  it('envoie le nom d\'une playlist à la main, ou rien s\'il est vide', async () => {
    client.createHandMadePlaylistChallenge.mockReturnValue(of(challenge));
    client.editHandMadePool.mockReturnValue(of(undefined));

    await api.createHandMade('  Soirée ', [1, 2]);
    expect(client.createHandMadePlaylistChallenge).toHaveBeenLastCalledWith({ title: 'Soirée', deezerTrackIds: [1, 2] });
    await api.createHandMade('   ', [1]);
    expect(client.createHandMadePlaylistChallenge).toHaveBeenLastCalledWith({ title: undefined, deezerTrackIds: [1] });
    await api.editHandMadePool('abc', ' ', [3]);
    expect(client.editHandMadePool).toHaveBeenLastCalledWith('abc', { title: undefined, deezerTrackIds: [3] });
  });

  it.each([
    ['getPlaylistImports', () => api.imports()],
    ['getHandMadePool', () => api.handMadePool('abc')],
    ['getPlaylistDeletionImpact', () => api.deletionImpact('abc')],
    ['getPlaylistGroupChallenges', () => api.groupChallenges()],
    ['getPlaylistCreatorGroups', () => api.creatorGroups('abc')],
    ['getPlaylistGroupChallengeDetail', () => api.groupChallengeDetail('abc', 2)],
    ['getMyPlaylists', () => api.mine()],
    ['getUnavailablePlaylistTracks', () => api.unavailable('abc')],
  ] as const)('%s : une lecture ratée donne null', async (method, call) => {
    client[method].mockReturnValue(refused('common.unexpected', 500));

    expect(await call()).toBeNull();
  });

  it('retirer une préparation déjà disparue compte comme fait, une autre erreur non', async () => {
    client.deletePlaylistImport.mockReturnValueOnce(of(undefined)).mockReturnValueOnce(refused('playlists.import_not_found', 404)).mockReturnValueOnce(refused('common.unexpected', 500));

    expect(await api.deleteImport('1')).toBe(true);
    expect(await api.deleteImport('1')).toBe(true);
    expect(await api.deleteImport('1')).toBe(false);
  });

  it('convertit les préparations : état inconnu pris pour « en préparation », absents en valeurs sûres', async () => {
    const row = { id: 'i1', link: 'l', title: 'T', coverUrl: undefined, done: 1, total: 4, ahead: undefined, errorCode: undefined };
    client.getPlaylistImports.mockReturnValue(of({ imports: [{ ...row, status: 'waiting' }, { ...row, status: 'failed', errorCode: 'playlists.invalid_playlist' }, { ...row, status: 'autre' }] }));

    const imports = await api.imports();

    expect(imports?.map(i => i.status)).toEqual(['waiting', 'failed', 'preparing']);
    expect(imports?.[0]).toEqual({ id: 'i1', link: 'l', title: 'T', coverUrl: null, status: 'waiting', done: 1, total: 4, ahead: 0, errorCode: null });
    expect(imports?.[1].errorCode).toBe('playlists.invalid_playlist');
  });

  it('convertit « Tes playlists » : sorte, date et valeurs absentes', async () => {
    const row = { code: 'a', title: 'T', coverUrl: undefined, lastActivityAt: '2026-12-20T10:00:00Z' };
    client.getMyPlaylists.mockReturnValue(of({ playlists: [{ ...row, kind: 'spotify' }, { ...row, kind: 'hand' }, { ...row, kind: 'autre' }] }));

    const view = await api.mine();

    expect(view?.refreshing).toBe(0);
    expect(view?.imports).toEqual([]);
    expect(view?.playlists.map(p => p.kind)).toEqual(['spotify', 'hand', 'deezer']);
    expect(view?.playlists[0]).toMatchObject({
      coverUrl: null, lastActivityAt: new Date('2026-12-20T10:00:00Z'), announcedTracks: null, gone: false, seenTracks: 0, playableTracks: null, newTracks: null, currentPlayableTracks: null,
    });
  });

  it('convertit la préparation, la liste à la main, l\'impact d\'une suppression et les titres indisponibles', async () => {
    client.preparePlaylist.mockReturnValue(of({ left: 3, unavailable: true }));
    client.getHandMadePool.mockReturnValue(of({ title: 'T', tracks: [{ deezerTrackId: 1, artist: 'A', title: 'B', silent: true }] }));
    client.getPlaylistDeletionImpact.mockReturnValue(of({ linksPlayed: 1, groupChallenges: 2, friendSessions: 3 }));
    client.getUnavailablePlaylistTracks.mockReturnValue(of({ tracks: undefined, announcedTracks: undefined, sourceCapped: true }));
    client.getPlaylistCreatorGroups.mockReturnValue(of({ groups: [{ groupId: 1, name: 'G', busy: false, proposed: true }] }));

    expect(await api.prepare(' p ')).toEqual({ kind: 'ok', left: 3, unavailable: true });
    expect(client.preparePlaylist).toHaveBeenCalledWith({ playlist: 'p' });
    expect(await api.handMadePool('abc')).toEqual({ title: 'T', tracks: [{ deezerTrackId: 1, artist: 'A', title: 'B', silent: true }] });
    expect(await api.deletionImpact('abc')).toEqual({ linksPlayed: 1, groupChallenges: 2, friendSessions: 3 });
    expect(await api.unavailable('abc')).toEqual({ tracks: null, announcedTracks: null, sourceCapped: true });
    expect(await api.creatorGroups('abc')).toEqual([{ groupId: 1, name: 'G', busy: false, proposed: true }]);
  });

  it('convertit les défis de groupe et leur détail : dates en texte, absents en null', async () => {
    client.getPlaylistGroupChallenges.mockReturnValue(of({ challenges: [{ code: 'a', title: 'T', groupName: 'G', memberCount: 3, playedCount: 1, groupId: 2, isMine: true, isActive: true, expiresAt: '2026-12-30T00:00:00Z', playedBy: ['x'] }] }));
    client.getPlaylistGroupChallengeDetail.mockReturnValue(of({ groupName: 'G', expiresAt: '2026-12-30T00:00:00Z', endedAt: '2026-12-29T00:00:00Z', isActive: false, isMine: false, memberCount: 2, playedCount: 1, members: [{ pseudo: 'p', played: false, isMe: true }] }));

    expect((await api.groupChallenges())?.[0]).toMatchObject({ creatorPseudo: null, myScore: null, myRank: null, endedAt: null, expiresAt: new Date('2026-12-30T00:00:00Z') });
    const detail = await api.groupChallengeDetail('a', 2);
    expect(detail?.endedAt).toEqual(new Date('2026-12-29T00:00:00Z'));
    expect(detail?.members).toEqual([{ pseudo: 'p', played: false, score: null, isMe: true }]);
  });

  it.each([
    ['searchPlaylistTracks', () => api.search('abc', ' daft ')],
    ['searchHandMadeTracks', () => api.searchTracks(' daft ')],
  ] as const)('%s : résultats, Deezer en panne, trop de demandes, autre erreur', async (method, call) => {
    const hit = { deezerTrackId: 1, artist: 'A', title: 'T', previewUrl: 'u' };
    client[method]
      .mockReturnValueOnce(of({ hits: [hit] }))
      .mockReturnValueOnce(refused('playlists.deezer_unavailable', 503))
      .mockReturnValueOnce(refused('common.too_many_requests', 429))
      .mockReturnValueOnce(refused('common.unexpected', 500));

    expect(await call()).toEqual({ kind: 'ok', hits: [hit] });
    expect(client[method].mock.lastCall?.at(-1)).toBe('daft');
    expect(await call()).toEqual({ kind: 'deezer_unavailable' });
    expect(await call()).toEqual({ kind: 'too_many_requests' });
    expect(await call()).toEqual({ kind: 'error' });
  });

  it('ajoute un morceau retrouvé à la place du perdu, et dit les refus que l\'écran connaît', async () => {
    const add = () => api.addTrack('abc', { deezerTrackId: 5, artist: 'A', title: 'T', previewUrl: 'u' }, { artist: 'SA', title: 'ST' });
    client.addPlaylistTrack
      .mockReturnValueOnce(of(undefined))
      .mockReturnValueOnce(refused('playlists.additions_limit_reached'))
      .mockReturnValueOnce(refused('common.too_many_requests', 429))
      .mockReturnValueOnce(refused('playlists.challenge_not_found', 404));

    expect(await add()).toEqual({ kind: 'ok' });
    expect(client.addPlaylistTrack).toHaveBeenCalledWith('abc', { deezerTrackId: 5, sourceArtist: 'SA', sourceTitle: 'ST' });
    expect(await add()).toEqual({ kind: 'additions_limit_reached' });
    expect(await add()).toEqual({ kind: 'too_many_requests' });
    expect(await add()).toEqual({ kind: 'error' });
  });

  it('signale un problème ; en échec, rend l\'erreur à dire', async () => {
    const info = { userAgent: 'ua' } as unknown as Parameters<PlaylistsApi['report']>[2];
    client.reportPlaylistProblem.mockReturnValueOnce(of(undefined)).mockReturnValueOnce(refused('common.too_many_requests', 429));

    expect(await api.report('abc', ' panne ', info)).toEqual({ kind: 'ok' });
    expect(client.reportPlaylistProblem).toHaveBeenCalledWith('abc', { message: 'panne', client: { userAgent: 'ua' } });
    expect(await api.report('abc', 'panne', info)).toEqual({ kind: 'failed', error: { code: 'common.too_many_requests', status: 429, traceId: 't' } });
  });
});

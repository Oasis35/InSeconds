import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PlaylistsClient } from '../../api/playlists/api.generated';
import { AdminPlaylistsApi } from './playlists.api';

describe('AdminPlaylistsApi', () => {
  const client = { listAdminPlaylists: vi.fn(), getAdminPlaylistActivity: vi.fn(), getAdminPlayerPlaylists: vi.fn(), getAdminPlaylist: vi.fn(), refreshAdminPlaylist: vi.fn(), maskAdminPlaylistTitle: vi.fn(), unmaskAdminPlaylistTitle: vi.fn(), getAdminPlaylistHistory: vi.fn(), getAdminPlaylistRun: vi.fn(), listAdminDeletedPlaylists: vi.fn(), deleteAdminDeletedPlaylist: vi.fn() };
  const raw = {
    id: 3, title: 'Rock', kind: 'spotify', creatorPseudo: undefined, createdAt: new Date('2026-12-01T10:00:00Z'), lastPlayedAt: undefined,
    lastActivityAt: new Date('2026-12-02T10:00:00Z'), challenges: 1, sessions: 0, finished: 0, abandoned: 0, announced: undefined, playable: 10,
    silent: 1, replaced: 0, sentSilent: 0, checkedAt: new Date('2026-12-20T09:00:00Z'), nextCheckAt: undefined, gone: false, stale: false, searching: true, problem: true,
  };

  function create(): AdminPlaylistsApi {
    TestBed.configureTestingModule({ providers: [AdminPlaylistsApi, { provide: PlaylistsClient, useValue: client }] });
    return TestBed.inject(AdminPlaylistsApi);
  }

  it('convertit la liste : dates en texte, valeurs absentes en null', async () => {
    client.listAdminPlaylists.mockReturnValue(of({ playlists: [raw] }));

    const [playlist] = await create().list();

    expect(playlist).toMatchObject({
      id: 3, creatorPseudo: null, createdAt: '2026-12-01T10:00:00.000Z', lastPlayedAt: null, announced: null, playable: 10, silent: 1,
      checkedAt: '2026-12-20T09:00:00.000Z', nextCheckAt: null, searching: true, problem: true,
    });
  });

  it('convertit la fréquentation : le jour en texte (l\'API l\'écrit déjà ainsi), les défis créés en troisième chiffre', async () => {
    const day = { date: '2026-12-26', started: 4, finished: 3, players: 2, created: 1 };
    client.getAdminPlaylistActivity.mockReturnValue(of({ today: { ...day, date: new Date('2026-12-27T00:00:00Z') }, days: [day] }));

    const activity = await create().activity();

    expect(activity.today.day).toBe('2026-12-27');
    expect(activity.days).toEqual([{ day: '2026-12-26', games: 4, finished: 3, players: 2, extra: 1 }]);
  });

  it('convertit les playlists d\'un joueur : sans pseudo ni score en null', async () => {
    client.getAdminPlayerPlaylists.mockReturnValue(of({
      created: 2, sessions: 3, atOthers: 1, playlists: [{ id: 13, title: 'Rock', challenges: 2, sessions: 9 }],
      games: [{ title: 'Rock', creatorPseudo: undefined, startedAt: new Date('2026-12-26T10:00:00Z'), status: 'Pending', score: undefined }],
    }));

    expect(await create().forPlayer('p1')).toEqual({
      created: 2, games: 3, atOthers: 1, playlists: [{ id: 13, title: 'Rock', challenges: 2, games: 9 }],
      recent: [{ title: 'Rock', creator: null, startedAt: '2026-12-26T10:00:00.000Z', status: 'Pending', score: null }],
    });
    expect(client.getAdminPlayerPlaylists).toHaveBeenCalledWith('p1');
  });

  it('convertit la fiche : morceaux et pool', async () => {
    client.getAdminPlaylist.mockReturnValue(of({
      playlist: raw,
      tracks: [{ position: 1, artist: 'A', title: 'T', state: 'replaced', substitution: 'same_isrc', silentNotedAt: undefined }],
      pool: [{ artist: 'B', title: 'U', state: 'unknown', addedAt: new Date('2026-12-03T10:00:00Z'), checkedAt: undefined, replacementArtist: undefined, replacementTitle: undefined, replacementKind: undefined }],
    }));

    const detail = await create().find(3);

    expect(client.getAdminPlaylist).toHaveBeenCalledWith(3);
    expect(detail.tracks[0]).toMatchObject({ state: 'replaced', substitution: 'same_isrc', silentNotedAt: null });
    expect(detail.pool[0]).toMatchObject({ state: 'unknown', addedAt: '2026-12-03T10:00:00.000Z', checkedAt: null, replacementArtist: null });
    expect(detail.search).toBeNull();
    expect(detail.composition).toBeNull();
  });

  it('convertit l\'avancement de la recherche des muets', async () => {
    const search = { replaced: 2, withoutVersion: 1, left: 4, state: 'running', since: new Date('2026-12-20T09:00:00Z') };
    client.getAdminPlaylist.mockReturnValue(of({ playlist: raw, tracks: [], pool: [], search }));

    expect((await create().find(3)).search).toEqual({ ...search, since: '2026-12-20T09:00:00.000Z' });
  });

  it('convertit le compte de la playlist', async () => {
    const composition = { replaced: 129, duplicates: 21, missing: 7, overLimit: 0 };
    client.getAdminPlaylist.mockReturnValue(of({ playlist: raw, tracks: [], pool: [], composition }));

    expect((await create().find(3)).composition).toEqual(composition);
  });

  it('relance la vérification d\'une playlist', async () => {
    client.refreshAdminPlaylist.mockReturnValue(of(undefined));
    await create().refresh(7);
    expect(client.refreshAdminPlaylist).toHaveBeenCalledWith(7);
  });

  it('convertit le journal et le détail d\'une ligne', async () => {
    const run = { id: 9, at: new Date('2026-12-20T09:00:00Z'), scope: 'pool', forced: true, gone: false, announcedBefore: undefined, announcedAfter: undefined, playableBefore: 6, playableAfter: 5, silentBefore: 0, silentAfter: 1, changedTracks: 1 };
    client.getAdminPlaylistHistory.mockReturnValue(of({ runs: [run] }));
    client.getAdminPlaylistRun.mockReturnValue(of({ run, changes: [{ artist: 'A', title: 'T', kind: 'turned_silent' }] }));
    const api = create();

    expect(await api.history(3)).toEqual([expect.objectContaining({ id: 9, at: '2026-12-20T09:00:00.000Z', scope: 'pool', forced: true, announcedBefore: null, playableAfter: 5 })]);
    expect((await api.run(3, 9)).changes).toEqual([{ artist: 'A', title: 'T', kind: 'turned_silent' }]);

    client.getAdminPlaylistRun.mockReturnValue(of({ run, changes: [{ artist: 'A', title: 'T', kind: 'replaced', replacementArtist: 'B', replacementTitle: 'U' }] }));
    expect((await api.run(3, 9)).changes[0].replacement).toBe('B · U');
    expect(client.getAdminPlaylistRun).toHaveBeenCalledWith(3, 9);
  });

  it('convertit les playlists supprimées : dates en texte, valeurs absentes en null', async () => {
    client.listAdminDeletedPlaylists.mockReturnValue(of({ playlists: [
      { playlistId: -5, title: undefined, kind: 'spotify', deletedAt: new Date('2026-12-20T10:00:00Z'), purgeAt: new Date('2027-06-18T10:00:00Z'), announced: 40, playable: undefined, silent: undefined },
    ] }));

    const [deleted] = await create().deleted();

    expect(deleted).toEqual({
      playlistId: -5, title: null, kind: 'spotify', deletedAt: '2026-12-20T10:00:00.000Z', purgeAt: '2027-06-18T10:00:00.000Z', announced: 40, playable: null, silent: null,
    });
  });

  it('efface pour de bon une playlist supprimée', async () => {
    client.deleteAdminDeletedPlaylist.mockReturnValue(of(undefined));

    await create().eraseDeleted(77);

    expect(client.deleteAdminDeletedPlaylist).toHaveBeenCalledWith(77);
  });

  it('masque le titre d\'une playlist, ou le rétablit', async () => {
    client.maskAdminPlaylistTitle.mockReturnValue(of(undefined));
    client.unmaskAdminPlaylistTitle.mockReturnValue(of(undefined));

    const api = create();
    await api.setTitleMasked(3, true);
    await api.setTitleMasked(4, false);

    expect(client.maskAdminPlaylistTitle).toHaveBeenCalledExactlyOnceWith(3);
    expect(client.unmaskAdminPlaylistTitle).toHaveBeenCalledExactlyOnceWith(4);
  });
});

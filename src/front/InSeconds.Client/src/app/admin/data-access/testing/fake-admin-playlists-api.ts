import { Provider } from '@angular/core';
import { AdminDeletedPlaylist, AdminPlaylist, AdminPlaylistDetail, AdminRefreshRun, AdminRefreshRunDetail } from '../../domain/admin-playlist';
import { ModeActivity } from '../../domain/mode-activity';
import { PlayerPlaylists } from '../../domain/player-modes';
import { AdminPlaylistsApi } from '../playlists.api';

export function adminPlaylist(overrides: Partial<AdminPlaylist> = {}): AdminPlaylist {
  return {
    id: 1, title: 'Années 80', titleMasked: false, shownTitle: 'Années 80', kind: 'deezer', creatorPseudo: 'Alice', createdAt: '2026-12-01T10:00:00Z', lastPlayedAt: '2026-12-10T10:00:00Z',
    lastActivityAt: '2026-12-10T10:00:00Z', challenges: 1, sessions: 2, finished: 1, abandoned: 1, announced: 40, playable: 38, silent: 0, replaced: 0,
    sentSilent: 0, checkedAt: '2026-12-20T09:00:00Z', nextCheckAt: '2026-12-21T09:00:00Z', gone: false, stale: false, searching: false, problem: false, ...overrides,
  };
}

export function adminPlaylistDetail(overrides: Partial<AdminPlaylistDetail> = {}): AdminPlaylistDetail {
  return {
    playlist: adminPlaylist(),
    tracks: [{ position: 1, artist: 'Daft Punk', title: 'One More Time', state: 'playable', substitution: null, silentNotedAt: null }],
    pool: [],
    silent: null,
    originUrl: null,
    search: null,
    composition: null,
    ...overrides,
  };
}

export function adminRefreshRun(overrides: Partial<AdminRefreshRun> = {}): AdminRefreshRun {
  return {
    id: 1, at: '2026-12-20T09:00:00Z', scope: 'source', forced: false, gone: false, announcedBefore: 40, announcedAfter: 42, playableBefore: 38, playableAfter: 39,
    silentBefore: 2, silentAfter: 3, changedTracks: 0, ...overrides,
  };
}

export function adminDeletedPlaylist(overrides: Partial<AdminDeletedPlaylist> = {}): AdminDeletedPlaylist {
  return {
    playlistId: 77, title: 'Vieux tubes', kind: 'deezer', deletedAt: '2026-12-20T10:00:00Z', purgeAt: '2027-06-18T10:00:00Z', announced: 40, playable: 38, silent: 2, ...overrides,
  };
}

export function playerPlaylists(overrides: Partial<PlayerPlaylists> = {}): PlayerPlaylists {
  return { created: 0, games: 0, atOthers: 0, playlists: [], recent: [], ...overrides };
}

function defaults() {
  return {
    list: vi.fn<() => Promise<AdminPlaylist[]>>(() => Promise.resolve([])),
    activity: vi.fn<() => Promise<ModeActivity>>(() => Promise.resolve({ today: { day: '2026-12-27', games: 0, finished: 0, players: 0, extra: 0 }, days: [] })),
    forPlayer: vi.fn<(playerId: string) => Promise<PlayerPlaylists>>(() => Promise.resolve(playerPlaylists())),
    deleted: vi.fn<() => Promise<AdminDeletedPlaylist[]>>(() => Promise.resolve([])),
    eraseDeleted: vi.fn<(playlistId: number) => Promise<void>>(() => Promise.resolve()),
    refresh: vi.fn<(id: number) => Promise<void>>(() => Promise.resolve()),
    setTitleMasked: vi.fn<(id: number, masked: boolean) => Promise<void>>(() => Promise.resolve()),
    history: vi.fn<(id: number) => Promise<AdminRefreshRun[]>>(() => Promise.resolve([])),
    run: vi.fn<(id: number, runId: number) => Promise<AdminRefreshRunDetail>>((_id, runId) => Promise.resolve({ run: adminRefreshRun({ id: runId }), changes: [] })),
    find: vi.fn<(id: number) => Promise<AdminPlaylistDetail>>(() => Promise.resolve(adminPlaylistDetail())),
  } satisfies Record<keyof AdminPlaylistsApi, unknown>;
}

export type FakeAdminPlaylistsApi = ReturnType<typeof defaults>;

/** Faux `AdminPlaylistsApi` : chaque méthode est un espion qui réussit par défaut. */
export function fakeAdminPlaylistsApi(overrides: Partial<FakeAdminPlaylistsApi> = {}): FakeAdminPlaylistsApi {
  return { ...defaults(), ...overrides };
}

export function provideAdminPlaylistsApiFake(api: FakeAdminPlaylistsApi): Provider {
  return { provide: AdminPlaylistsApi, useValue: api };
}

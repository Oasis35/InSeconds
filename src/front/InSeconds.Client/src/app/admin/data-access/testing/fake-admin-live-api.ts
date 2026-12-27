import { Provider } from '@angular/core';
import { AdminLive } from '../../domain/admin-live';
import { PlayerLive } from '../../domain/player-modes';
import { AdminLiveApi } from '../live.api';

export function adminLive(overrides: Partial<AdminLive> = {}): AdminLive {
  return {
    open: true, aboard: ['Léa', 'Tom'], activity: { today: { day: '2026-12-27', games: 3, players: 2, extra: 12 }, days: [] },
    mostMissed: [{ artist: 'Queen', title: 'Innuendo', count: 9, total: 10 }], leastLiked: [], ...overrides,
  };
}

export function playerLive(overrides: Partial<PlayerLive> = {}): PlayerLive {
  return { games: 0, record: null, activeDays: 0, stopsPerGame: 5, recent: [], ...overrides };
}

export type FakeAdminLiveApi = { read: ReturnType<typeof vi.fn<() => Promise<AdminLive>>>; forPlayer: ReturnType<typeof vi.fn<(playerId: string) => Promise<PlayerLive>>> };

export function fakeAdminLiveApi(read: () => Promise<AdminLive> = () => Promise.resolve(adminLive()), forPlayer: (playerId: string) => Promise<PlayerLive> = () => Promise.resolve(playerLive())): FakeAdminLiveApi {
  return { read: vi.fn(read), forPlayer: vi.fn(forPlayer) };
}

export function provideAdminLiveApiFake(api: FakeAdminLiveApi): Provider {
  return { provide: AdminLiveApi, useValue: api };
}

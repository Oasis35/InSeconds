import { Provider } from '@angular/core';
import { AdminLive } from '../../domain/admin-live';
import { AdminLiveApi } from '../live.api';

export function adminLive(overrides: Partial<AdminLive> = {}): AdminLive {
  return {
    open: true, aboard: ['Léa', 'Tom'], activity: { today: { day: '2026-12-27', games: 3, players: 2, extra: 12 }, days: [] },
    mostMissed: [{ artist: 'Queen', title: 'Innuendo', count: 9, total: 10 }], leastLiked: [], ...overrides,
  };
}

export type FakeAdminLiveApi = { read: ReturnType<typeof vi.fn<() => Promise<AdminLive>>> };

export function fakeAdminLiveApi(read: () => Promise<AdminLive> = () => Promise.resolve(adminLive())): FakeAdminLiveApi {
  return { read: vi.fn(read) };
}

export function provideAdminLiveApiFake(api: FakeAdminLiveApi): Provider {
  return { provide: AdminLiveApi, useValue: api };
}

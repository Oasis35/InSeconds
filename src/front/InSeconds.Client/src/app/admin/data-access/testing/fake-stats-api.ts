import { Provider } from '@angular/core';
import { Stats } from '../../domain/stats';
import { StatsApi } from '../stats.api';

export function stats(overrides: Partial<Stats> = {}): Stats {
  return {
    days: 30,
    current: { playersPerDay: 19.3, regulars: 16, stayed: 11, stayedEligible: 196 },
    previous: { playersPerDay: 17.1, regulars: 18, stayed: 3, stayedEligible: 40 },
    weeks: [
      { start: '2026-12-08', regulars: 15, others: 9, newcomers: 4 },
      { start: '2026-12-15', regulars: 16, others: 8, newcomers: 2 },
    ],
    sources: [
      { key: 'unknown', arrived: 129, day1Eligible: 129, day1Returned: 12, day7Eligible: 129, day7Returned: 11 },
      { key: 'search', arrived: 13, day1Eligible: 12, day1Returned: 2, day7Eligible: 9, day7Returned: 0 },
      { key: 'instagram', arrived: 2, day1Eligible: 1, day1Returned: 0, day7Eligible: 0, day7Returned: 0 },
    ],
    everyArrival: true,
    ...overrides,
  };
}

function defaults() {
  return {
    getStats: vi.fn<(days: number, mode: string | null) => Promise<Stats>>(days => Promise.resolve(stats({ days }))),
  } satisfies Record<keyof StatsApi, unknown>;
}

export type FakeStatsApi = ReturnType<typeof defaults>;

export function fakeStatsApi(overrides: Partial<FakeStatsApi> = {}): FakeStatsApi {
  return { ...defaults(), ...overrides };
}

export function provideStatsApiFake(api: FakeStatsApi): Provider {
  return { provide: StatsApi, useValue: api };
}

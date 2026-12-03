import { Provider } from '@angular/core';
import { RepairTrack, TodayRepair } from '../../domain/today-repair';
import { TodayRepairApi } from '../today-repair.api';

export function repairTrack(overrides: Partial<RepairTrack> = {}): RepairTrack {
  return { position: 1, artist: 'Eminem', title: 'Lose Yourself', replaceBlocked: null, ...overrides };
}

/** Un défi du jour réparable : cinq morceaux, aucune partie. */
export function todayRepair(overrides: Partial<TodayRepair> = {}): TodayRepair {
  return {
    date: '2026-10-05', hasChallenge: true, startedSessions: 0, pendingSessions: 0, regenerateBlocked: false,
    tracks: Array.from({ length: 5 }, (_, i) => repairTrack({ position: i + 1, artist: `Artiste ${i + 1}`, title: `Titre ${i + 1}` })),
    ...overrides,
  };
}

function defaults() {
  return {
    load: vi.fn<() => Promise<TodayRepair>>(() => Promise.resolve(todayRepair())),
    generate: vi.fn<() => Promise<void>>(() => Promise.resolve()),
    replaceTrack: vi.fn<(position: number) => Promise<void>>(() => Promise.resolve()),
    regenerate: vi.fn<() => Promise<void>>(() => Promise.resolve()),
  } satisfies Record<keyof TodayRepairApi, unknown>;
}

export type FakeTodayRepairApi = ReturnType<typeof defaults>;

/** Faux `TodayRepairApi` : chaque méthode est un espion qui réussit par défaut. */
export function fakeTodayRepairApi(overrides: Partial<FakeTodayRepairApi> = {}): FakeTodayRepairApi {
  return { ...defaults(), ...overrides };
}

export function provideTodayRepairApiFake(api: FakeTodayRepairApi): Provider {
  return { provide: TodayRepairApi, useValue: api };
}

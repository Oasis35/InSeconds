import { Provider } from '@angular/core';
import { ForcedTracks } from '../../domain/forced-tracks';
import { ForcedTracksApi } from '../forced-tracks.api';

/** Demain pour le faux : un défi de 5 morceaux, aucun imposé. */
export const FAKE_FORCED: ForcedTracks = { date: '2026-12-05', required: 5, generated: false, trackIds: [], replacedToday: 0 };

function defaults() {
  return {
    get: vi.fn<() => Promise<ForcedTracks>>(() => Promise.resolve(FAKE_FORCED)),
    set: vi.fn<(trackIds: readonly number[]) => Promise<void>>(() => Promise.resolve()),
  } satisfies Record<keyof ForcedTracksApi, unknown>;
}

export type FakeForcedTracksApi = ReturnType<typeof defaults>;

/** Faux `ForcedTracksApi` : chaque méthode est un espion qui réussit par défaut ; les tests remplacent ce qui les intéresse. */
export function fakeForcedTracksApi(overrides: Partial<FakeForcedTracksApi> = {}): FakeForcedTracksApi {
  return { ...defaults(), ...overrides };
}

export function provideForcedTracksApiFake(api: FakeForcedTracksApi): Provider {
  return { provide: ForcedTracksApi, useValue: api };
}

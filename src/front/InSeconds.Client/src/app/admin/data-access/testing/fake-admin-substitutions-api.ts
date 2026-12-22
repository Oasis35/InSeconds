import { Provider } from '@angular/core';
import { AdminSubstitution, NO_SUBSTITUTION_COUNTS, SubstitutionFilters } from '../../domain/admin-substitution';
import { AdminSubstitutionsApi, SubstitutionPage } from '../substitutions.api';

export function adminSubstitution(overrides: Partial<AdminSubstitution> = {}): AdminSubstitution {
  return {
    id: 1, originalDeezerTrackId: 11, originalArtist: 'Asaf Avidan & the Mojos', originalTitle: 'One Day', originalDurationSeconds: 220,
    replacementDeezerTrackId: 12, replacementArtist: 'Asaf Avidan', replacementTitle: 'One Day (Remix)', replacementDurationSeconds: 330,
    kind: 'close_version', rejected: false, decision: 'unreviewed', gapSeconds: 110, reasons: ['partial_artist', 'large_gap'], playlists: [], ...overrides,
  };
}

export function substitutionPage(items: AdminSubstitution[], overrides: Partial<SubstitutionPage> = {}): SubstitutionPage {
  return { items, total: items.length, counts: { ...NO_SUBSTITUTION_COUNTS, toReview: items.length }, playlist: null, ...overrides };
}

function defaults() {
  return {
    list: vi.fn<(filters: SubstitutionFilters, page: number, pageSize: number) => Promise<SubstitutionPage>>(() => Promise.resolve(substitutionPage([]))),
    confirm: vi.fn<(id: number) => Promise<void>>(() => Promise.resolve()),
    reject: vi.fn<(id: number) => Promise<void>>(() => Promise.resolve()),
    replace: vi.fn<(id: number, deezerTrackId: number) => Promise<void>>(() => Promise.resolve()),
    restore: vi.fn<(id: number) => Promise<void>>(() => Promise.resolve()),
  } satisfies Record<keyof AdminSubstitutionsApi, unknown>;
}

export type FakeAdminSubstitutionsApi = ReturnType<typeof defaults>;

/** Faux `AdminSubstitutionsApi` : chaque méthode est un espion qui réussit par défaut. */
export function fakeAdminSubstitutionsApi(overrides: Partial<FakeAdminSubstitutionsApi> = {}): FakeAdminSubstitutionsApi {
  return { ...defaults(), ...overrides };
}

export function provideAdminSubstitutionsApiFake(api: FakeAdminSubstitutionsApi): Provider {
  return { provide: AdminSubstitutionsApi, useValue: api };
}

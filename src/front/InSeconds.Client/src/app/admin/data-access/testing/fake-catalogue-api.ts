import { Provider } from '@angular/core';
import { DeezerResult, PoolTheme, PoolTrack, PreviewRecheckResult, ThemeAssignment } from '../../domain/pool-track';
import { Candidate, CandidateSort } from '../../domain/candidates';
import { CandidateVideos, VideoDetail, VideoOutcome } from '../../domain/videos';
import { CheckedPlaylist, FollowedPlaylist, Sources } from '../../domain/sources';
import { Contributor, ContributionsSummary, VotesSummary } from '../../domain/contributions';
import { Substitution } from '../../domain/substitutions';
import { CatalogueApi } from '../catalogue.api';

/** Erreur telle que la lève le client NSwag quand l'API répond par un `ProblemDetails` (cf. `toAppError`). */
export function problem(status: number, code: string, traceId = '0123456789abcdef0123456789abcdef') {
  return { status, code, traceId };
}

/** Un morceau du pool pour les tests (cf. `PoolTrackFixture`). */
export { poolTrack } from '../../domain/testing/pool-track.fixture';

export function deezerResult(overrides: Partial<DeezerResult> = {}): DeezerResult {
  return { deezerTrackId: 42, artist: 'E2E Artist', title: 'E2E Track', previewUrl: 'https://preview/42.mp3', ...overrides };
}

/** Un candidat du sas pour les tests : lu, avec un extrait, à traiter. */
export function candidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: 1, deezerTrackId: 1001, priority: null, source: 'manual', status: 'ready', artist: 'Artiste', title: 'Titre', releaseYear: 2024, rank: 500_000,
    preview: 'available', inCatalogue: false, isDismissed: false, isAdding: false, proposalCount: 0, proposedBy: null,
    inVote: false, votes: { yes: 0, no: 0, unknown: 0 }, voteResultReady: false,
    artistFans: null, playlistCount: null, artistFoundPercent: null, artistAnswerCount: 0, artistPoolTrackCount: 0,
    youtubeVideoId: null, youtubeState: null, ...overrides,
  };
}

/** Un remplacement pour les tests : une version proche, 3 s d'écart. */
export function substitution(overrides: Partial<Substitution> = {}): Substitution {
  return {
    id: 1, originalDeezerTrackId: 11, originalArtist: 'Daft Punk', originalTitle: 'One More Time', originalDurationSeconds: 320,
    replacementDeezerTrackId: 12, replacementArtist: 'Daft Punk', replacementTitle: 'One More Time (Radio Edit)', replacementDurationSeconds: 317,
    kind: 'close_version', origin: 'deezer_playlist', createdAt: new Date('2026-12-20T21:12:00Z'), ...overrides,
  };
}

/** Les « Sources » pour les tests : une playlist suivie, un pool qui manque de morceaux récents, suggestions fermées. */
export function sources(overrides: Partial<Sources> = {}): Sources {
  return {
    enabled: false,
    perRun: 20,
    maxPlaylists: 10,
    candidatesWithoutFans: 0,
    playlists: [followedPlaylist()],
    youtube: { configured: false, enabled: false, findClipsEnabled: false, searchesToday: 0, pendingCount: 0 },
    pool: {
      total: 100,
      bands: [
        { from: null, to: 2009, count: 38, percent: 38, targetPercent: 15 },
        { from: 2010, to: 2014, count: 21, percent: 21, targetPercent: 25 },
        { from: 2015, to: 2019, count: 19, percent: 19, targetPercent: 30 },
        { from: 2020, to: 2022, count: 8, percent: 8, targetPercent: 20 },
        { from: 2023, to: null, count: 5, percent: 5, targetPercent: 10 },
      ],
    },
    ...overrides,
  };
}

/** Une vidéo YouTube pour les tests : embarquable, lue ce matin. */
export function videoDetail(overrides: Partial<VideoDetail> = {}): VideoDetail {
  return {
    videoId: 'dQw4w9WgXcQ', title: 'Clip officiel', channel: 'Chaîne officielle', views: 1_234_567, durationSeconds: 215, embeddable: true,
    readAt: new Date('2026-12-10T14:05:00Z'), stale: false, ...overrides,
  };
}

export function followedPlaylist(overrides: Partial<FollowedPlaylist> = {}): FollowedPlaylist {
  return { playlistId: 5310238702, title: 'Top Hits 2015', trackCount: 60, lastReadAt: null, lastAdded: null, ...overrides };
}

export function checkedPlaylist(overrides: Partial<CheckedPlaylist> = {}): CheckedPlaylist {
  return { playlistId: 888, title: 'Hits France 2020', trackCount: 50, alreadyFollowed: false, ...overrides };
}

export function contributionsSummary(overrides: Partial<ContributionsSummary> = {}): ContributionsSummary {
  return { enabled: true, contributors: 3, proposalsThisWeek: 7, ...overrides };
}

/** La fiche d'un contributeur pour les tests : douze propositions, huit ajoutées, trois écartées, une en attente. */
export function contributor(overrides: Partial<Contributor> = {}): Contributor {
  return {
    playerId: 'p1', proposed: 12, pending: 1, added: 8, dismissed: 3, voted: 2,
    votes: [
      { deezerTrackId: 4, artist: 'Alizée', title: 'Moi... Lolita', choice: 'yes', votedAt: '2026-12-03T10:00:00Z', outcome: 'pending', decidedAt: null },
      { deezerTrackId: 5, artist: 'Stromae', title: 'Alors on danse', choice: 'unknown', votedAt: '2026-12-02T10:00:00Z', outcome: 'added', decidedAt: '2026-12-02T20:00:00Z' },
    ],
    recent: [
      { deezerTrackId: 1, artist: 'Danny Wilson', title: 'Mary\'s Prayer', proposedAt: '2026-12-02T10:00:00Z', outcome: 'pending', decidedAt: null },
      { deezerTrackId: 2, artist: 'The Weeknd', title: 'Blinding Lights', proposedAt: '2026-12-01T10:00:00Z', outcome: 'added', decidedAt: '2026-12-01T18:00:00Z' },
      { deezerTrackId: 3, artist: 'Los del Río', title: 'Macarena', proposedAt: '2026-11-29T10:00:00Z', outcome: 'dismissed', decidedAt: '2026-11-30T09:00:00Z' },
    ],
    ...overrides,
  };
}

export function votesSummary(overrides: Partial<VotesSummary> = {}): VotesSummary {
  return { open: 2, ...overrides };
}

function defaults() {
  return {
    listTracks: vi.fn<() => Promise<PoolTrack[]>>(() => Promise.resolve([])),
    addTrack: vi.fn<(deezerTrackId: number) => Promise<void>>(() => Promise.resolve()),
    renameTrack: vi.fn<(id: number, artist: string, title: string, genre?: string, altTitles?: readonly string[]) => Promise<void>>(() => Promise.resolve()),
    setTrackDisabled: vi.fn<(id: number, isDisabled: boolean) => Promise<void>>(() => Promise.resolve()),
    recheckPreviews: vi.fn<(ids: readonly number[]) => Promise<PreviewRecheckResult[]>>(
      ids => Promise.resolve(ids.map(id => ({ id, preview: 'available' as const, previewMissingSince: null, answered: true }))),
    ),
    deleteTrack: vi.fn<(id: number) => Promise<void>>(() => Promise.resolve()),
    listThemes: vi.fn<() => Promise<PoolTheme[]>>(() => Promise.resolve([])),
    addTheme: vi.fn<(name: string) => Promise<void>>(() => Promise.resolve()),
    renameTheme: vi.fn<(id: number, name: string) => Promise<void>>(() => Promise.resolve()),
    setThemeIcon: vi.fn<(id: number, icon: string | null) => Promise<void>>(() => Promise.resolve()),
    deleteTheme: vi.fn<(id: number) => Promise<void>>(() => Promise.resolve()),
    clearTheme: vi.fn<(id: number) => Promise<number>>(() => Promise.resolve(0)),
    setTrackThemes: vi.fn<(id: number, themeIds: readonly number[]) => Promise<void>>(() => Promise.resolve()),
    assignTracksToThemes: vi.fn<(assignments: readonly ThemeAssignment[]) => Promise<number>>(a => Promise.resolve(a.reduce((n, x) => n + x.trackIds.length, 0))),
    listCandidates: vi.fn<(sort?: CandidateSort) => Promise<Candidate[]>>(() => Promise.resolve([])),
    rereadCandidates: vi.fn<() => Promise<number>>(() => Promise.resolve(0)),
    rereadCandidateFans: vi.fn<() => Promise<number>>(() => Promise.resolve(0)),
    dismissCandidates: vi.fn<(ids: readonly number[], dismissed: boolean) => Promise<void>>(() => Promise.resolve()),
    addCandidates: vi.fn<(ids: readonly number[]) => Promise<{ queued: number; skipped: number }>>(
      ids => Promise.resolve({ queued: ids.length, skipped: 0 }),
    ),
    submitCandidatesToVote: vi.fn<(ids: readonly number[], open: boolean) => Promise<{ changed: number; skipped: number }>>(
      ids => Promise.resolve({ changed: ids.length, skipped: 0 }),
    ),
    sendTrackToVote: vi.fn<(deezerTrackId: number) => Promise<{ created: boolean }>>(() => Promise.resolve({ created: true })),
    getVotesSummary: vi.fn<() => Promise<VotesSummary>>(() => Promise.resolve(votesSummary())),
    getSources: vi.fn<() => Promise<Sources>>(() => Promise.resolve(sources())),
    checkPlaylist: vi.fn<(input: string) => Promise<CheckedPlaylist>>(() => Promise.resolve(checkedPlaylist())),
    followPlaylist: vi.fn<(input: string) => Promise<FollowedPlaylist>>(() => Promise.resolve(followedPlaylist({ playlistId: 888, title: 'Hits France 2020', trackCount: 50 }))),
    unfollowPlaylist: vi.fn<(playlistId: number) => Promise<void>>(() => Promise.resolve()),
    runSuggestions: vi.fn<() => Promise<boolean>>(() => Promise.resolve(true)),
    listVideos: vi.fn<() => Promise<CandidateVideos>>(() => Promise.resolve({ configured: false, unavailable: false, items: [] })),
    previewVideo: vi.fn<(value: string) => Promise<VideoOutcome<VideoDetail>>>(() => Promise.resolve({ ok: true, value: videoDetail() })),
    setVideo: vi.fn<(candidateId: number, value: string) => Promise<VideoOutcome<VideoDetail>>>(() => Promise.resolve({ ok: true, value: videoDetail() })),
    removeVideo: vi.fn<(candidateId: number) => Promise<void>>(() => Promise.resolve()),
    findClips: vi.fn<() => Promise<VideoOutcome<number>>>(() => Promise.resolve({ ok: true, value: 0 })),
    getContributionsSummary: vi.fn<() => Promise<ContributionsSummary>>(() => Promise.resolve(contributionsSummary())),
    getContributor: vi.fn<(playerId: string) => Promise<Contributor>>(playerId => Promise.resolve(contributor({ playerId }))),
    listSubstitutions: vi.fn<() => Promise<Substitution[]>>(() => Promise.resolve([])),
    substitutionPreviewUrl: vi.fn<(deezerTrackId: number) => Promise<string>>(id => Promise.resolve(`https://preview/${id}.mp3`)),
    candidatePreviewUrl: vi.fn<(id: number) => Promise<string>>(() => Promise.resolve('https://preview/candidate.mp3')),
    searchDeezer: vi.fn<(query: string) => Promise<DeezerResult[]>>(() => Promise.resolve([])),
    findReplacements: vi.fn<(track: Pick<PoolTrack, 'artist' | 'title' | 'deezerTrackId'>) => Promise<DeezerResult[]>>(() => Promise.resolve([])),
    replaceSource: vi.fn<(id: number, deezerTrackId: number) => Promise<void>>(() => Promise.resolve()),
    findPreviewUrl: vi.fn<(track: Pick<PoolTrack, 'artist' | 'title' | 'deezerTrackId'>) => Promise<string | null>>(
      () => Promise.resolve(null),
    ),
  } satisfies Record<keyof CatalogueApi, unknown>;
}

export type FakeCatalogueApi = ReturnType<typeof defaults>;

/** Faux `CatalogueApi` : chaque méthode est un espion qui réussit par défaut ; les tests remplacent ce qui les intéresse. */
export function fakeCatalogueApi(overrides: Partial<FakeCatalogueApi> = {}): FakeCatalogueApi {
  return { ...defaults(), ...overrides };
}

export function provideCatalogueApiFake(api: FakeCatalogueApi): Provider {
  return { provide: CatalogueApi, useValue: api };
}

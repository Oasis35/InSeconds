import { Provider } from '@angular/core';
import { PermissionDefinition, PlayerGame, RegisteredPlayer, RegisteredPlayersPage } from '../../domain/registered-player';
import { AdminNotificationsApi } from '../notifications.api';
import { AdminPlayersApi } from '../players.api';

export function registeredPlayer(overrides: Partial<RegisteredPlayer> = {}): RegisteredPlayer {
  return {
    id: 'a', pseudo: 'Alice', email: 'alice@example.com', createdAt: '2026-09-01T10:00:00Z',
    lastSeenAt: '2026-09-24T09:00:00Z', gamesPlayed: 12, isAdmin: false, permissions: [], currentStreak: 0,
    streakFreezes: 0, streakProtected: false, ...overrides,
  };
}

/** Le droit de testeur : accordable, pas sensible. */
export const TESTER: PermissionDefinition = { key: 'players.tester', sensitive: false, grantable: true };

export function playersPage(players: readonly RegisteredPlayer[], nextDayReturnRate: number | null = null): RegisteredPlayersPage {
  return { players, nextDayReturnRate };
}

export function playerGame(overrides: Partial<PlayerGame> = {}): PlayerGame {
  return { date: '2026-09-24', status: 'Completed', score: 3200, freezesUsed: 0, freezeEarned: false, ...overrides };
}

function defaults() {
  return {
    list: vi.fn<() => Promise<RegisteredPlayersPage>>(() => Promise.resolve(playersPage([]))),
    listPseudos: vi.fn<() => Promise<{ id: string; pseudo: string }[]>>(() => Promise.resolve([])),
    history: vi.fn<(playerId: string) => Promise<PlayerGame[]>>(() => Promise.resolve([])),
    listPermissionDefinitions: vi.fn<() => Promise<PermissionDefinition[]>>(() => Promise.resolve([TESTER])),
    setPermission: vi.fn<(playerId: string, key: string, enabled: boolean) => Promise<void>>(() => Promise.resolve()),
    resetPseudo: vi.fn<(playerId: string) => Promise<string | null>>(() => Promise.resolve('Joueur4242')),
  } satisfies Record<keyof AdminPlayersApi, unknown>;
}

export type FakeAdminPlayersApi = ReturnType<typeof defaults>;

/** Faux `AdminPlayersApi` : chaque méthode est un espion qui réussit par défaut. */
export function fakeAdminPlayersApi(overrides: Partial<FakeAdminPlayersApi> = {}): FakeAdminPlayersApi {
  return { ...defaults(), ...overrides };
}

/** Les essais et la réinitialisation des notifications : chaque envoi d'essai répond « envoyé » vers un appareil. */
export function fakeAdminNotificationsApi() {
  return {
    sendTest: vi.fn(() => Promise.resolve([{ device: 'Chrome · Android', outcome: 'sent' as const }])),
    reset: vi.fn(() => Promise.resolve()),
  };
}

export function provideAdminPlayersApiFake(api: FakeAdminPlayersApi, notifications = fakeAdminNotificationsApi()): Provider {
  return [{ provide: AdminPlayersApi, useValue: api }, { provide: AdminNotificationsApi, useValue: notifications }];
}

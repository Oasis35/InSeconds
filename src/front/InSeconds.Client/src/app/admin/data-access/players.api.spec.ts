import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { PlayersClient } from '../../api/players/api.generated';
import { AdminNotificationsApi } from './notifications.api';
import { AdminPlayersApi } from './players.api';

describe('AdminPlayersApi', () => {
  const client = { listPlayerDailyStats: vi.fn(), getPlayerHistory: vi.fn() };
  const players = { listRegisteredPlayers: vi.fn(), resetPlayerPseudo: vi.fn(), listPermissionDefinitions: vi.fn(), grantPermission: vi.fn(), revokePermission: vi.fn() };

  const notifications = { subscribers: vi.fn(() => Promise.resolve(new Map([['a', { devices: ['Chrome · Android'], types: ['daily.reminder'] }]]))) };

  function create(): AdminPlayersApi {
    TestBed.configureTestingModule({
      providers: [AdminPlayersApi, { provide: DailyClient, useValue: client }, { provide: PlayersClient, useValue: players }, { provide: AdminNotificationsApi, useValue: notifications }],
    });
    return TestBed.inject(AdminPlayersApi);
  }

  it('assemble l\'identité de Players et les colonnes du jeu du jour par identifiant, instants gardés en texte', async () => {
    players.listRegisteredPlayers.mockReturnValue(of({
      players: [
        { id: 'a', pseudo: 'Alice', email: 'a@x.fr', createdAt: '2026-09-01T10:00:00+00:00', lastSeenAt: '2026-09-24T09:00:00+00:00', isAdmin: true, permissions: ['players.tester'] },
        { id: 'b', pseudo: 'Bob', email: 'b@x.fr', createdAt: new Date('2026-09-02T10:00:00Z'), lastSeenAt: undefined, isAdmin: false, permissions: [] },
        { id: 'c', pseudo: 'Cam', email: 'c@x.fr', createdAt: '2026-09-03T10:00:00+00:00', lastSeenAt: undefined, isAdmin: false, permissions: [] },
      ],
    }));
    client.listPlayerDailyStats.mockReturnValue(of({
      players: [
        { playerId: 'b', gamesPlayed: 0, currentStreak: 0, streakFreezes: 0, streakProtected: true },
        { playerId: 'a', gamesPlayed: 3, currentStreak: 2, streakFreezes: 1, streakProtected: false },
      ],
      nextDayReturnRate: 62.5,
    }));
    const { players: list, nextDayReturnRate } = await create().list();
    expect(nextDayReturnRate).toBe(62.5);
    expect(list.map(p => p.id)).toEqual(['a', 'b', 'c']);
    expect(list[0]).toMatchObject({ id: 'a', createdAt: '2026-09-01T10:00:00+00:00', lastSeenAt: '2026-09-24T09:00:00+00:00', isAdmin: true, permissions: ['players.tester'], gamesPlayed: 3, currentStreak: 2, streakFreezes: 1 });
    expect(list[1]).toMatchObject({ createdAt: '2026-09-02T10:00:00.000Z', lastSeenAt: null, streakProtected: true });
    expect(list.map(p => p.notifications?.devices ?? null)).toEqual([['Chrome · Android'], null, null]);
    // Un compte que le jeu du jour ne connaît pas : ni partie ni série.
    expect(list[2]).toMatchObject({ gamesPlayed: 0, currentStreak: 0, streakFreezes: 0, streakProtected: false });
  });

  it('rend null quand personne n\'a joué sur la période du retour le lendemain', async () => {
    players.listRegisteredPlayers.mockReturnValue(of({ players: [] }));
    client.listPlayerDailyStats.mockReturnValue(of({ players: [], nextDayReturnRate: undefined }));
    expect((await create().list()).nextDayReturnRate).toBeNull();
  });

  it('convertit les parties : jour en texte, score absent en null, statut inconnu en Expired', async () => {
    client.getPlayerHistory.mockReturnValue(of({
      games: [
        { date: '2026-09-24', status: 'Completed', score: 3200, freezesUsed: 1, freezeEarned: true },
        { date: new Date('2026-09-23T00:00:00Z'), status: 'Weird', score: undefined, freezesUsed: 0, freezeEarned: false },
      ],
    }));
    const games = await create().history('a');
    expect(client.getPlayerHistory).toHaveBeenCalledWith('a');
    expect(games).toEqual([
      { date: '2026-09-24', status: 'Completed', score: 3200, freezesUsed: 1, freezeEarned: true },
      { date: '2026-09-23', status: 'Expired', score: null, freezesUsed: 0, freezeEarned: false },
    ]);
  });

  it('lit les droits que l\'écran montre', async () => {
    players.listPermissionDefinitions.mockReturnValue(of({ permissions: [{ key: 'players.tester', sensitive: false, grantable: true }] }));
    expect(await create().listPermissionDefinitions()).toEqual([{ key: 'players.tester', sensitive: false, grantable: true }]);
  });

  it('donne ou retire un droit selon le choix', async () => {
    players.grantPermission.mockReturnValue(of(undefined));
    players.revokePermission.mockReturnValue(of(undefined));
    const api = create();
    await api.setPermission('a', 'players.tester', true);
    expect(players.grantPermission).toHaveBeenCalledWith('a', 'players.tester');
    await api.setPermission('a', 'players.tester', false);
    expect(players.revokePermission).toHaveBeenCalledWith('a', 'players.tester');
  });

  it('remet le pseudo à zéro et rend le pseudo attribué', async () => {
    players.resetPlayerPseudo.mockReturnValue(of({ pseudo: 'Joueur4242' }));
    expect(await create().resetPseudo('a')).toBe('Joueur4242');
    expect(players.resetPlayerPseudo).toHaveBeenCalledWith('a');
  });

  it('rend null quand l\'API ne donne aucun pseudo', async () => {
    players.resetPlayerPseudo.mockReturnValue(of({}));
    expect(await create().resetPseudo('a')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { AdminCounts } from './admin-counts';
import { AdminPlayersStore, permissionId } from './players.store';
import {
  FakeAdminPlayersApi, TESTER, fakeAdminPlayersApi, playerGame, provideAdminPlayersApiFake, registeredPlayer, playersPage,
} from './testing/fake-admin-players-api';
import { problem } from './testing/fake-catalogue-api';

describe('AdminPlayersStore', () => {
  const alice = registeredPlayer({ id: 'a' });
  const bob = registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr' });

  let api: FakeAdminPlayersApi;

  function create(overrides: Partial<FakeAdminPlayersApi> = {}) {
    api = fakeAdminPlayersApi({ list: vi.fn(async () => playersPage([alice, bob])), ...overrides });
    TestBed.configureTestingModule({ providers: [provideAdminPlayersApiFake(api), AdminPlayersStore] });
    return TestBed.inject(AdminPlayersStore);
  }

  it('charge les comptes et renseigne l\'effectif de l\'onglet', async () => {
    const store = create();
    await store.load();
    expect(store.players()).toEqual([alice, bob]);
    expect(store.isFulfilled()).toBe(true);
    expect(TestBed.inject(AdminCounts).players()).toBe(2);
  });

  it('garde l\'erreur de chargement', async () => {
    const store = create({ list: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) });
    await store.load();
    expect(store.error()?.code).toBe('common.unexpected');
    expect(TestBed.inject(AdminCounts).players()).toBeNull();
  });

  it('un compteur de séries filtre la liste, le même clic ou « tous » la rend, et il se combine au texte', async () => {
    const streaker = registeredPlayer({ id: 's', pseudo: 'Serie', email: 'serie@test.fr', currentStreak: 9 });
    const store = create({ list: vi.fn(async () => playersPage([alice, bob, streaker])) });
    await store.load();

    store.toggleStreakFilter('long');
    expect(store.filteredPlayers()).toEqual([streaker]);
    expect(store.streakFilter()).toBe('long');

    store.setFilter('nobody');
    expect(store.filteredPlayers()).toEqual([]);
    store.setFilter('');

    store.toggleStreakFilter('long');
    expect(store.streakFilter()).toBeNull();
    expect(store.filteredPlayers()).toHaveLength(3);

    store.toggleStreakFilter('short');
    store.clearStreakFilter();
    expect(store.filteredPlayers()).toHaveLength(3);
  });

  it('filtre par pseudo ou email', async () => {
    const store = create();
    await store.load();
    store.setFilter('test.fr');
    expect(store.filteredPlayers()).toEqual([bob]);
  });

  it('déplie une ligne et lit son historique', async () => {
    const games = [playerGame()];
    const store = create({ history: vi.fn(async () => games) });
    await store.load();
    const pending = store.toggle('a');
    expect(store.expandedHistory()).toEqual({ games: null, status: 'loading' });
    await pending;
    expect(store.expandedId()).toBe('a');
    expect(store.expandedHistory()).toEqual({ games, status: 'idle' });
  });

  it('replie la ligne au second clic, et relit l\'historique à chaque dépliage', async () => {
    const store = create({ history: vi.fn(async () => [playerGame()]) });
    await store.load();
    await store.toggle('a');
    await store.toggle('a');
    expect(store.expandedId()).toBeNull();
    expect(store.expandedHistory()).toBeNull();
    await store.toggle('a');
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it('une seule ligne dépliée à la fois', async () => {
    const store = create();
    await store.load();
    await store.toggle('a');
    await store.toggle('b');
    expect(store.expandedId()).toBe('b');
    expect(api.history).toHaveBeenLastCalledWith('b');
  });

  it('garde l\'historique déjà lu si le rechargement échoue', async () => {
    const games = [playerGame()];
    const history = vi.fn(async () => games);
    const store = create({ history });
    await store.load();
    await store.toggle('a');
    await store.toggle('a');
    history.mockRejectedValueOnce(problem(500, 'common.unexpected'));
    await store.toggle('a');
    expect(store.expandedHistory()).toEqual({ games, status: 'error' });
  });

  it('signale l\'erreur quand rien n\'a encore été lu', async () => {
    const store = create({ history: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) });
    await store.load();
    await store.toggle('a');
    expect(store.expandedHistory()).toEqual({ games: null, status: 'error' });
  });

  it('ignore la réponse d\'un historique devenu inutile', async () => {
    let resolveFirst!: (games: ReturnType<typeof playerGame>[]) => void;
    const history = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValue([]);
    const store = create({ history });
    await store.load();
    const first = store.toggle('a');
    await store.toggle('b');
    resolveFirst([playerGame()]);
    await first;
    expect(store.expandedId()).toBe('b');
    expect(store.expandedHistory()).toEqual({ games: [], status: 'idle' });
    expect(store.histories()['a']).toBeUndefined();
  });

  describe('droits', () => {
    it('lit les droits que l\'écran montre en même temps que les comptes', async () => {
      const store = create();
      await store.load();
      expect(api.listPermissionDefinitions).toHaveBeenCalledTimes(1);
      expect(store.definitions()).toEqual([TESTER]);
    });

    it('donne un droit puis le retire, sans changer l\'état avant la réponse de l\'API', async () => {
      const store = create({ list: vi.fn(async () => playersPage([registeredPlayer({ id: 'b' })])) });
      await store.load();
      const pending = store.setPermission('b', 'players.tester', true);
      expect(store.permissionPending()).toEqual([permissionId('b', 'players.tester')]);
      expect(store.players()[0].permissions).toEqual([]);
      expect(await pending).toBe(true);
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
      expect(store.players()[0].permissions).toEqual(['players.tester']);
      expect(store.permissionPending()).toEqual([]);

      await store.setPermission('b', 'players.tester', false);
      expect(api.setPermission).toHaveBeenLastCalledWith('b', 'players.tester', false);
      expect(store.players()[0].permissions).toEqual([]);
    });

    it('garde les droits triés et ceux des autres comptes', async () => {
      const store = create({ list: vi.fn(async () => playersPage([registeredPlayer({ id: 'a', permissions: ['players.tester'] }), registeredPlayer({ id: 'b', permissions: ['catalogue.contribute'] })])) });
      await store.load();
      await store.setPermission('b', 'players.tester', true);
      expect(store.players().map(p => p.permissions)).toEqual([['players.tester'], ['catalogue.contribute', 'players.tester']]);
    });

    it('garde l\'état d\'avant et signale l\'erreur quand l\'API refuse', async () => {
      const store = create({
        list: vi.fn(async () => playersPage([registeredPlayer({ id: 'b' })])),
        setPermission: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))),
      });
      await store.load();
      expect(await store.setPermission('b', 'players.tester', true)).toBe(false);
      expect(store.players()[0].permissions).toEqual([]);
      expect(store.permissionError()?.code).toBe('common.not_found');
      expect(store.permissionPending()).toEqual([]);

      await store.setPermission('b', 'players.tester', true);
      expect(api.setPermission).toHaveBeenCalledTimes(2);
    });

    it('ignore un second clic pendant que le premier attend', async () => {
      let resolve!: () => void;
      const store = create({
        list: vi.fn(async () => playersPage([registeredPlayer({ id: 'b' })])),
        setPermission: vi.fn(() => new Promise<void>(r => { resolve = r; })),
      });
      await store.load();
      const first = store.setPermission('b', 'players.tester', true);
      expect(await store.setPermission('b', 'players.tester', false)).toBe(false);
      resolve();
      await first;
      expect(api.setPermission).toHaveBeenCalledTimes(1);
      expect(store.players()[0].permissions).toEqual(['players.tester']);
    });
  });

  describe('remise à zéro d\'un pseudo', () => {
    it('montre le pseudo attribué par l\'API, seulement après sa réponse', async () => {
      const store = create();
      await store.load();
      const pending = store.resetPseudo('b');
      expect(store.pseudoResetPending()).toEqual(['b']);
      expect(store.players().find(p => p.id === 'b')?.pseudo).toBe('Bob');
      expect(await pending).toBe(true);
      expect(api.resetPseudo).toHaveBeenCalledWith('b');
      expect(store.players().find(p => p.id === 'b')?.pseudo).toBe('Joueur4242');
      expect(store.pseudoResetPending()).toEqual([]);
    });

    it('garde le pseudo et signale l\'erreur quand l\'API refuse', async () => {
      const store = create({ resetPseudo: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) });
      await store.load();
      expect(await store.resetPseudo('b')).toBe(false);
      expect(store.players().find(p => p.id === 'b')?.pseudo).toBe('Bob');
      expect(store.pseudoResetError()?.code).toBe('common.not_found');
    });
  });
});

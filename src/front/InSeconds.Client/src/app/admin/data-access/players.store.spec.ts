import { TestBed } from '@angular/core/testing';
import { AdminPlayersStore, permissionId } from './players.store';
import {
  FakeAdminPlayersApi, TESTER, fakeAdminPlayersApi, playerGame, provideAdminPlayersApiFake, registeredPlayer, playersPage,
} from './testing/fake-admin-players-api';
import { FakeCatalogueApi, contributor, fakeCatalogueApi, problem, provideCatalogueApiFake } from './testing/fake-catalogue-api';

describe('AdminPlayersStore', () => {
  const alice = registeredPlayer({ id: 'a' });
  const bob = registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr' });

  let api: FakeAdminPlayersApi;
  let catalogue: FakeCatalogueApi;

  function create(overrides: Partial<FakeAdminPlayersApi> = {}, catalogueOverrides: Partial<FakeCatalogueApi> = {}) {
    catalogue = fakeCatalogueApi(catalogueOverrides);
    api = fakeAdminPlayersApi({ list: vi.fn(async () => playersPage([alice, bob])), ...overrides });
    TestBed.configureTestingModule({ providers: [provideAdminPlayersApiFake(api), provideCatalogueApiFake(catalogue), AdminPlayersStore] });
    return TestBed.inject(AdminPlayersStore);
  }

  it('charge les comptes et renseigne l\'effectif de l\'onglet', async () => {
    const store = create();
    await store.load();
    expect(store.players()).toEqual([alice, bob]);
    expect(store.isFulfilled()).toBe(true);
  });

  it('garde l\'erreur de chargement', async () => {
    const store = create({ list: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) });
    await store.load();
    expect(store.error()?.code).toBe('common.unexpected');
  });

  it('un nouveau chargement après une erreur repasse par l\'état de chargement puis réussit', async () => {
    const list = vi.fn()
      .mockRejectedValueOnce(problem(500, 'common.unexpected'))
      .mockResolvedValueOnce(playersPage([alice]));
    const store = create({ list });
    await store.load();
    expect(store.error()).not.toBeNull();

    const retry = store.load();
    expect(store.isPending()).toBe(true);
    await retry;

    expect(store.error()).toBeNull();
    expect(store.players()).toEqual([alice]);
  });

  it('un compteur de séries filtre la liste, le même clic ou « tous » la rend, et il se combine au texte', async () => {
    const streaker = registeredPlayer({ id: 's', pseudo: 'Serie', email: 'serie@test.fr', currentStreak: 9 });
    const store = create({ list: vi.fn(async () => playersPage([alice, bob, streaker])) });
    await store.load();

    store.toggleCountFilter('long');
    expect(store.filteredPlayers()).toEqual([streaker]);
    expect(store.countFilter()).toBe('long');

    store.setFilter('nobody');
    expect(store.filteredPlayers()).toEqual([]);
    expect(store.isNarrowed()).toBe(true);
    store.setFilter('');

    store.toggleCountFilter('long');
    expect(store.countFilter()).toBeNull();
    expect(store.filteredPlayers()).toHaveLength(3);
    expect(store.isNarrowed()).toBe(false);

    store.toggleCountFilter('short');
    store.clearCountFilter();
    expect(store.filteredPlayers()).toHaveLength(3);
  });

  describe('récents, testeurs et tri', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const fresh = registeredPlayer({ id: 'f', pseudo: 'Fresh', email: 'fresh@test.fr', createdAt: daysAgo(1) });
    const old = registeredPlayer({ id: 'o', pseudo: 'Old', email: 'old@test.fr', createdAt: daysAgo(60), permissions: ['players.tester'] });
    const middle = registeredPlayer({ id: 'm', pseudo: 'Middle', email: 'middle@test.fr', createdAt: daysAgo(20) });

    async function loaded() {
      const store = create({ list: vi.fn(async () => playersPage([old, middle, fresh])) });
      await store.load();
      return store;
    }

    it('compte les inscrits récents et les testeurs sur tous les comptes, même une fois filtrée', async () => {
      const store = await loaded();
      expect(store.recentCount()).toBe(1);
      expect(store.testerCount()).toBe(1);

      store.toggleCountFilter('recent');
      store.setFilter('Old');
      expect(store.filteredPlayers()).toEqual([]);
      expect(store.recentCount()).toBe(1);
      expect(store.testerCount()).toBe(1);
    });

    it('« récents » ne garde que les inscrits de la semaine, « testeurs » ceux qui ont le droit', async () => {
      const store = await loaded();
      store.toggleCountFilter('recent');
      expect(store.filteredPlayers()).toEqual([fresh]);
      store.toggleCountFilter('testers');
      expect(store.filteredPlayers()).toEqual([old]);
      expect(store.countFilter()).toBe('testers');
    });

    it('un seul filtre de compteur à la fois : en poser un remplace l\'autre', async () => {
      const store = await loaded();
      store.toggleCountFilter('recent');
      store.toggleCountFilter('long');
      expect(store.countFilter()).toBe('long');
    });

    it('le tri « inscrits » met les derniers arrivés en tête, un second clic rend l\'ordre de l\'API', async () => {
      const store = await loaded();
      expect(store.filteredPlayers().map(p => p.id)).toEqual(['o', 'm', 'f']);
      store.toggleCreatedSort();
      expect(store.sort()).toBe('created');
      expect(store.filteredPlayers().map(p => p.id)).toEqual(['f', 'm', 'o']);
      store.toggleCreatedSort();
      expect(store.filteredPlayers().map(p => p.id)).toEqual(['o', 'm', 'f']);
    });

    it('« tout effacer » retire le texte et le filtre de compteur', async () => {
      const store = await loaded();
      store.toggleCountFilter('recent');
      store.setFilter('zzz');
      store.clearFilters();
      expect(store.countFilter()).toBeNull();
      expect(store.filter()).toBe('');
      expect(store.filteredPlayers()).toHaveLength(3);
    });
  });

  it('filtre par pseudo ou email', async () => {
    const store = create();
    await store.load();
    store.setFilter('test.fr');
    expect(store.filteredPlayers()).toEqual([bob]);
  });

  it('ouvre un compte et lit son historique', async () => {
    const games = [playerGame()];
    const store = create({ history: vi.fn(async () => games) });
    await store.load();
    const pending = store.show('a');
    expect(store.selectedHistory()).toEqual({ games: null, status: 'loading' });
    await pending;
    expect(store.selectedId()).toBe('a');
    expect(store.selectedHistory()).toEqual({ games, status: 'idle' });
  });

  it('ferme la feuille avec null, et relit l\'historique à chaque ouverture', async () => {
    const store = create({ history: vi.fn(async () => [playerGame()]) });
    await store.load();
    await store.show('a');
    await store.show(null);
    expect(store.selectedId()).toBeNull();
    expect(store.selectedHistory()).toBeNull();
    await store.show('a');
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  it('rouvrir le compte déjà ouvert ne relit rien', async () => {
    const store = create({ history: vi.fn(async () => [playerGame()]) });
    await store.load();
    await store.show('a');
    await store.show('a');
    expect(api.history).toHaveBeenCalledTimes(1);
  });

  it('un seul compte ouvert à la fois', async () => {
    const store = create();
    await store.load();
    await store.show('a');
    await store.show('b');
    expect(store.selectedId()).toBe('b');
    expect(api.history).toHaveBeenLastCalledWith('b');
  });

  it('garde l\'historique déjà lu si le rechargement échoue', async () => {
    const games = [playerGame()];
    const history = vi.fn(async () => games);
    const store = create({ history });
    await store.load();
    await store.show('a');
    await store.show(null);
    history.mockRejectedValueOnce(problem(500, 'common.unexpected'));
    await store.show('a');
    expect(store.selectedHistory()).toEqual({ games, status: 'error' });
  });

  it('signale l\'erreur quand rien n\'a encore été lu', async () => {
    const store = create({ history: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) });
    await store.load();
    await store.show('a');
    expect(store.selectedHistory()).toEqual({ games: null, status: 'error' });
  });

  it('ignore la réponse d\'un historique devenu inutile', async () => {
    let resolveFirst!: (games: ReturnType<typeof playerGame>[]) => void;
    const history = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValue([]);
    const store = create({ history });
    await store.load();
    const first = store.show('a');
    await store.show('b');
    resolveFirst([playerGame()]);
    await first;
    expect(store.selectedId()).toBe('b');
    expect(store.selectedHistory()).toEqual({ games: [], status: 'idle' });
    expect(store.histories()['a']).toBeUndefined();
  });

  describe('droits', () => {
    it('lit les droits que l\'écran montre en même temps que les comptes', async () => {
      const store = create();
      await store.load();
      expect(api.listPermissionDefinitions).toHaveBeenCalledTimes(1);
      expect(store.definitions()).toEqual([TESTER]);
    });

    it('donne un droit puis relit la liste : l\'état affiché est celui du serveur', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'b' })]))
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'b', permissions: ['players.tester'] })]))
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'b' })]));
      const store = create({ list });
      await store.load();
      const pending = store.setPermission('b', 'players.tester', true);
      expect(store.permissionPending()).toEqual([permissionId('b', 'players.tester')]);
      expect(store.players()[0].permissions).toEqual([]);
      expect(await pending).toBe(true);
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
      expect(list).toHaveBeenCalledTimes(2);
      expect(store.players()[0].permissions).toEqual(['players.tester']);
      expect(store.permissionPending()).toEqual([]);

      await store.setPermission('b', 'players.tester', false);
      expect(api.setPermission).toHaveBeenLastCalledWith('b', 'players.tester', false);
      expect(store.players()[0].permissions).toEqual([]);
    });

    it('la relecture après un droit garde la liste affichée (pas de retour au chargement)', async () => {
      const store = create({ list: vi.fn(async () => playersPage([registeredPlayer({ id: 'b' })])) });
      await store.load();
      const pending = store.setPermission('b', 'players.tester', true);
      expect(store.isFulfilled()).toBe(true);
      await pending;
      expect(store.isFulfilled()).toBe(true);
    });

    it('si la relecture échoue, l\'erreur est montrée avec la possibilité de réessayer', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'b' })]))
        .mockRejectedValueOnce(problem(500, 'common.unexpected'));
      const store = create({ list });
      await store.load();
      expect(await store.setPermission('b', 'players.tester', true)).toBe(true);
      expect(store.error()?.code).toBe('common.unexpected');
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
      expect(api.list).toHaveBeenCalledTimes(1);

      await store.setPermission('b', 'players.tester', true);
      expect(api.setPermission).toHaveBeenCalledTimes(2);
    });

    it('le refus du dernier admin (409) est gardé tel quel', async () => {
      const store = create({
        list: vi.fn(async () => playersPage([registeredPlayer({ id: 'a', isAdmin: true, permissions: ['players.admin'] })])),
        setPermission: vi.fn(() => Promise.reject(problem(409, 'players.last_admin'))),
      });
      await store.load();
      expect(await store.setPermission('a', 'players.admin', false)).toBe(false);
      expect(store.permissionError()?.code).toBe('players.last_admin');
      expect(store.players()[0].permissions).toEqual(['players.admin']);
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
    });

    it('changer de compte efface le refus du précédent', async () => {
      const store = create({ setPermission: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) });
      await store.load();
      await store.setPermission('a', 'players.tester', true);
      expect(store.permissionError()).not.toBeNull();
      await store.show('b');
      expect(store.permissionError()).toBeNull();
    });
  });

  describe('remise à zéro d\'un pseudo', () => {
    it('relit la liste après la réponse de l\'API : le pseudo montré est celui du serveur', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([alice, bob]))
        .mockResolvedValueOnce(playersPage([alice, registeredPlayer({ id: 'b', pseudo: 'Joueur4242' })]));
      const store = create({ list });
      await store.load();
      const pending = store.resetPseudo('b');
      expect(store.pseudoResetPending()).toEqual(['b']);
      expect(store.players().find(p => p.id === 'b')?.pseudo).toBe('Bob');
      expect(await pending).toBe(true);
      expect(api.resetPseudo).toHaveBeenCalledWith('b');
      expect(list).toHaveBeenCalledTimes(2);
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

  describe('contributeurs', () => {
    const lucas = registeredPlayer({ id: 'l', pseudo: 'Lucas', permissions: ['catalogue.contribute'] });

    it('compte les contributeurs et les filtre par leur droit', async () => {
      const store = create({ list: vi.fn(async () => playersPage([alice, lucas])) });
      await store.load();

      expect(store.contributorCount()).toBe(1);
      store.toggleCountFilter('contributors');
      expect(store.filteredPlayers()).toEqual([lucas]);
    });

    it('lit la fiche de contributeur du compte ouvert et la garde pendant une relecture', async () => {
      const store = create({ list: vi.fn(async () => playersPage([alice, lucas])) });
      await store.load();
      await store.show('l');

      await store.loadContributions('l');

      expect(catalogue.getContributor).toHaveBeenCalledWith('l');
      expect(store.selectedContribution()).toEqual({ contributor: contributor({ playerId: 'l' }), status: 'idle' });

      catalogue.getContributor.mockRejectedValueOnce(problem(500, 'common.unexpected'));
      await store.loadContributions('l');
      expect(store.selectedContribution()?.status).toBe('error');
      expect(store.selectedContribution()?.contributor).not.toBeNull();
    });

    it('ignore une fiche arrivée après la lecture d\'un autre compte', async () => {
      let resolveFirst!: (value: ReturnType<typeof contributor>) => void;
      const getContributor = vi.fn()
        .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
        .mockImplementation(async (id: string) => contributor({ playerId: id, proposed: 1 }));
      const store = create({ list: vi.fn(async () => playersPage([alice, lucas])) }, { getContributor });
      await store.load();

      const first = store.loadContributions('l');
      await store.loadContributions('a');
      resolveFirst(contributor({ playerId: 'l' }));
      await first;

      expect(store.contributions()['l']).toBeUndefined();
      expect(store.contributions()['a']?.proposed).toBe(1);
    });
  });

  it('à l\'ouverture : lit une première fois, puis relit sans vider la liste', async () => {
    const store = create();
    const first = store.open();
    expect(store.isPending()).toBe(true);
    await first;
    const again = store.open();
    expect(store.isPending()).toBe(false);
    expect(store.players()).toHaveLength(2);
    await again;
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(api.listPermissionDefinitions).toHaveBeenCalledTimes(1);
  });

  it('une relecture en échec se dit, « Réessayer » repart ; une relecture qui dépasse le chargement le termine', async () => {
    const store = create();
    await store.open();
    api.list.mockRejectedValueOnce(problem(500, 'common.unexpected'));
    await store.open();
    expect(store.error()).not.toBeNull();

    const retry = store.load();
    await store.setPermission('a', 'players.tester', true);
    await retry;
    expect(store.isFulfilled()).toBe(true);
  });

  it('l\'issue d\'un essai de notification ne se remontre pas à la visite suivante', async () => {
    const store = create();
    await store.show('a');
    await store.testNotification('a');
    await store.show(null);
    expect(store.notificationAction()).toBeNull();
  });

  it("envoie un essai, puis réinitialise et relit la liste", async () => {
    const store = create();

    await store.testNotification('a');
    expect(store.notificationAction()).toEqual({ playerId: 'a', pending: false, results: [{ device: 'Chrome · Android', outcome: 'sent' }], error: null });

    await store.resetNotifications('a');
    expect(store.notificationAction()).toEqual({ playerId: 'a', pending: false, results: null, error: null });
    expect(api.list).toHaveBeenCalledTimes(1);
  });
});

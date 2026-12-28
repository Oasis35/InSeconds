import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import {
  FakeAdminPlayersApi, TESTER, fakeAdminNotificationsApi, fakeAdminPlayersApi, playerGame, playersPage, provideAdminPlayersApiFake, registeredPlayer,
} from '../../data-access/testing/fake-admin-players-api';
import { fakeAdminLiveApi, playerLive, provideAdminLiveApiFake } from '../../data-access/testing/fake-admin-live-api';
import { fakeAdminPlaylistsApi, playerPlaylists, provideAdminPlaylistsApiFake } from '../../data-access/testing/fake-admin-playlists-api';
import { FakeCatalogueApi, contributor, fakeCatalogueApi, problem, provideCatalogueApiFake } from '../../data-access/testing/fake-catalogue-api';
import { AdminPlayersStore } from '../../data-access/players.store';
import { PlayerLive, PlayerPlaylists } from '../../domain/player-modes';
import { RegisteredPlayer } from '../../domain/registered-player';
import { isTranslated } from '../../domain/testing/translations';
import { fakeDetailRouting } from '../testing/fake-detail-routing';
import { PlayerPage } from './player.page';

describe('PlayerPage', () => {
  const alice = registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, gamesPlayed: 54, currentStreak: 12, streakFreezes: 2 });
  const bob = registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr', lastSeenAt: null });

  let api: FakeAdminPlayersApi;
  let catalogue: FakeCatalogueApi;
  const modalConfirm = vi.fn<(data: unknown) => Promise<boolean>>(() => Promise.resolve(true));

  beforeEach(() => modalConfirm.mockClear());

  async function render(id: string, options: {
    players?: RegisteredPlayer[]; api?: Partial<FakeAdminPlayersApi>; catalogue?: Partial<FakeCatalogueApi>; wide?: boolean; query?: Record<string, string>;
    playlists?: () => Promise<PlayerPlaylists>; live?: () => Promise<PlayerLive>;
  } = {}) {
    catalogue = fakeCatalogueApi(options.catalogue);
    api = fakeAdminPlayersApi({ list: vi.fn(async () => playersPage(options.players ?? [alice, bob])), ...options.api });
    const notifications = fakeAdminNotificationsApi();
    const routing = fakeDetailRouting(options.query);
    const params$ = new BehaviorSubject(convertToParamMap({ id }));
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideTranslateService(), provideAdminPlayersApiFake(api, notifications), provideCatalogueApiFake(catalogue), AdminPlayersStore,
      provideAdminPlaylistsApiFake(fakeAdminPlaylistsApi(options.playlists ? { forPlayer: vi.fn(options.playlists) } : {})), provideAdminLiveApiFake(fakeAdminLiveApi(undefined, options.live)),
      { provide: ModalService, useValue: { confirm: modalConfirm } }, { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
      { provide: Location, useFactory: () => Object.assign(Object.create(null), routing.location) },
      { provide: ActivatedRoute, useValue: { ...routing.route, paramMap: params$, snapshot: { ...routing.route.snapshot, paramMap: params$.value } } },
    ] });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(routing.router.navigate as never);
    const fixture = TestBed.createComponent(PlayerPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await flushMicrotasks();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    await settle();
    const find = (testid: string) => element.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
    const openDetail = async (card: string) => {
      find(card)!.querySelector<HTMLElement>('[data-testid="open-detail"]')!.click();
      await settle();
    };
    return { fixture, element, settle, find, notifications, openDetail, routing, goTo: async (next: string) => { params$.next(convertToParamMap({ id: next })); await settle(); } };
  }

  const switchOf = (element: HTMLElement, key = 'players.tester') =>
    element.querySelector(`[data-testid="permission-switch"][data-permission="${key}"]`) as HTMLButtonElement | null;

  it('dit qui est ce compte et ses chiffres du Défi, jamais son email', async () => {
    const { element, find } = await render('a');
    expect(find('player-pseudo')?.textContent).toBe('Alice');
    expect(find('player-admin-badge')).not.toBeNull();
    expect(find('player-facts')?.textContent).toContain('01/09/2026');
    expect(['games', 'streak', 'freezes'].map(id => find(`figure-${id}`)?.querySelector('dd')?.textContent)).toEqual(['54', '12', '2']);
    expect(element.textContent).not.toContain('@example.com');
    expect(find('admin-detail')).toBeNull();
  });

  it('un compte jamais vu le dit', async () => {
    expect((await render('b')).find('player-facts')?.textContent).toContain('admin.players.neverSeenYet');
  });

  it('un compte inconnu (effacé, lien périmé) : la page le dit, le retour à la liste reste', async () => {
    const { find } = await render('inconnu');
    expect(find('player-unknown')).not.toBeNull();
    expect(find('back-to-players')?.getAttribute('href')).toBe('/admin/joueurs');
  });

  it('un compte tout neuf, absent de la liste déjà lue : la page le cherche avant de le dire effacé', async () => {
    const carol = registeredPlayer({ id: 'c', pseudo: 'Carol' });
    const { find, goTo } = await render('a');
    let release!: () => void;
    api.list.mockImplementation(() => new Promise(resolve => { release = () => resolve(playersPage([alice, bob, carol])); }));
    await goTo('c');
    expect(find('player-loading')).not.toBeNull();
    expect(find('player-unknown')).toBeNull();
    release();
    await goTo('c');
    expect(find('player-pseudo')?.textContent).toBe('Carol');
  });

  it('un échec de lecture se réessaie', async () => {
    const list = vi.fn().mockRejectedValueOnce(problem(500, 'common.unexpected')).mockResolvedValueOnce(playersPage([alice]));
    const { find, settle } = await render('a', { api: { list } });
    find('admin-retry')!.click();
    await settle();
    expect(find('player-pseudo')?.textContent).toBe('Alice');
  });

  it('d\'un joueur à l\'autre (recherche globale) sans quitter la page', async () => {
    const { find, goTo } = await render('a');
    await goTo('b');
    expect(find('player-pseudo')?.textContent).toBe('Bob');
    expect(api.history).toHaveBeenLastCalledWith('b');
  });

  it('la page quittée, le compte se referme : y revenir relit son historique', async () => {
    const { fixture } = await render('a');
    fixture.destroy();
    TestBed.createComponent(PlayerPage).detectChanges();
    expect(api.history).toHaveBeenCalledTimes(2);
  });

  describe('Playlists et Live', () => {
    const played = playerPlaylists({ created: 6, games: 23, atOthers: 17, playlists: [{ id: 13, title: 'Années 2000', challenges: 6, games: 9 }], recent: [{ title: 'Disney', creator: 'Léa', startedAt: '2026-12-19T12:00:00Z', status: 'Completed', score: 580 }] });
    const rode = playerLive({ games: 17, record: 1420, activeDays: 4, recent: [{ startedAt: '2026-12-26T12:00:00Z', score: 640, stops: 5 }] });
    const figures = (find: (id: string) => HTMLElement | null, ...ids: string[]) => ids.map(id => find(`figure-${id}`)?.querySelector('dd')?.textContent);

    it('leurs chiffres, et le détail de chacun', async () => {
      const { find, openDetail, routing } = await render('a', { playlists: async () => played, live: async () => rode });
      expect(figures(find, 'created', 'playlist-games', 'at-others')).toEqual(['6', '23', '17']);
      expect(figures(find, 'live-games', 'live-days')).toEqual(['17', '4']);
      expect(find('figure-live-record')?.textContent).toMatch(/1.420/);

      await openDetail('card-playlists');
      expect(routing.query()).toEqual({ detail: 'playlists' });
      expect(find('player-playlists')?.textContent).toContain('Années 2000');
      await openDetail('card-live');
      expect(find('player-live')?.textContent).toContain('640');
    });

    it('sans rien, les chiffres des playlists sont à zéro sans détail, et le Live n\'est montré qu\'à qui y a accès', async () => {
      const { find } = await render('b', { query: { detail: 'playlists' } });
      expect(figures(find, 'created', 'playlist-games', 'at-others')).toEqual(['0', '0', '0']);
      expect(find('card-playlists')?.querySelector('[data-testid="open-detail"]')).toBeNull();
      expect(find('admin-detail')).toBeNull();
      expect(find('card-live')).toBeNull();
    });

    it('un testeur qui n\'a jamais joué au Live a sa carte, sans détail', async () => {
      const { find } = await render('t', { players: [registeredPlayer({ id: 't', permissions: ['players.tester'] })] });
      expect(find('card-live')).not.toBeNull();
      expect(find('card-live')?.querySelector('[data-testid="open-detail"]')).toBeNull();
    });

    it('un mode qui ne se lit pas le dit dans sa carte, le reste de la page reste', async () => {
      const { find } = await render('a', { playlists: () => Promise.reject(problem(500, 'common.unexpected')), live: async () => rode });
      expect(find('card-playlists')?.textContent).toContain('admin.players.playlists.error');
      expect(find('card-live')?.textContent).toContain('17');
      expect(find('card-daily')?.textContent).toContain('54');
    });

    it('le Live qui ne se lit pas le dit, même sans le droit testeur : il a pu y jouer avant de le perdre', async () => {
      const { find } = await render('b', { live: () => Promise.reject(problem(500, 'common.unexpected')) });
      expect(find('card-live')?.textContent).toContain('admin.players.live.error');
    });

    it('toutes les clés des chiffres existent, au pluriel et au singulier', async () => {
      const { element } = await render('a', { playlists: async () => played, live: async () => rode });
      for (const label of Array.from(element.querySelectorAll('dt')).map(dt => dt.textContent!.replace(/One$/, ''))) {
        for (const key of [label, `${label}One`]) expect(isTranslated(key), key).toEqual({ fr: true, en: true });
      }
    });
  });

  describe('feuille de détail', () => {
    it('« Détail » du Défi ouvre l\'historique, avec son adresse ; la croix revient en arrière', async () => {
      const { find, openDetail, routing, settle } = await render('a', { api: { history: vi.fn(async () => [playerGame()]) } });
      await openDetail('card-daily');
      expect(routing.query()).toEqual({ detail: 'defi' });
      expect(find('admin-detail-title')?.textContent).toContain('Alice');
      expect(find('player-history')?.textContent).toContain('3200');
      expect(find('admin-player-page')?.style.paddingRight).toBe('27rem');

      find('admin-detail-close')!.click();
      await settle();
      expect(routing.location.back).toHaveBeenCalledTimes(1);
      expect(find('admin-detail')).toBeNull();
    });

    it('sur téléphone, plein écran ; un lien l\'ouvre sans clic', async () => {
      const { find } = await render('a', { wide: false, query: { detail: 'defi' } });
      expect(find('admin-detail')?.getAttribute('role')).toBe('dialog');
    });

    it('un détail que ce compte n\'a pas ne s\'ouvre pas', async () => {
      expect((await render('a', { query: { detail: 'contributions' } })).find('admin-detail')).toBeNull();
    });

    it('affiche l\'erreur quand l\'historique ne se lit pas', async () => {
      const { find } = await render('a', { query: { detail: 'defi' }, api: { history: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      expect(find('player-history')?.textContent).toContain('admin.players.historyError');
    });
  });

  describe('droits', () => {
    const SENSITIVE = { key: 'players.admin', sensitive: true, grantable: false };

    it('un admin n\'a aucun droit d\'office : il se donne et se retire le droit comme un autre compte', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: ['players.tester'] }), bob]))
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: [] }), bob]))
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: ['players.tester'] }), bob]));
      const r = await render('a', { api: { list } });
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('true');

      switchOf(r.element)!.click();
      await r.settle();
      expect(api.setPermission).toHaveBeenCalledWith('a', 'players.tester', false);
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('false');

      switchOf(r.element)!.click();
      await r.settle();
      expect(api.setPermission).toHaveBeenLastCalledWith('a', 'players.tester', true);
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('true');
    });

    it('donne un droit au clic, sans confirmation pour un droit ordinaire, puis relit la liste', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([alice, bob]))
        .mockResolvedValueOnce(playersPage([alice, registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr', permissions: ['players.tester'] })]));
      const r = await render('b', { api: { list } });

      switchOf(r.element)!.click();
      await r.settle();

      expect(modalConfirm).not.toHaveBeenCalled();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
      expect(list).toHaveBeenCalledTimes(2);
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('true');
    });

    it('un droit sensible demande confirmation : refusée, rien n\'est envoyé ; acceptée, le droit part', async () => {
      const r = await render('b', { players: [alice, registeredPlayer({ id: 'b', pseudo: 'Bob', permissions: ['players.admin'] })], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });

      modalConfirm.mockResolvedValueOnce(false);
      switchOf(r.element, 'players.admin')!.click();
      await r.settle();
      expect(modalConfirm).toHaveBeenCalledTimes(1);
      expect(modalConfirm.mock.calls[0][0]).toMatchObject({ tone: 'danger' });
      expect(api.setPermission).not.toHaveBeenCalled();

      modalConfirm.mockResolvedValueOnce(true);
      switchOf(r.element, 'players.admin')!.click();
      await r.settle();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.admin', false);
    });

    it('un droit que l\'écran ne donne pas ne se montre que pour qui l\'a', async () => {
      const r = await render('b', { api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      expect(switchOf(r.element, 'players.admin')).toBeNull();
    });

    it('le seul admin ne peut pas se retirer le droit : interrupteur désactivé, avec l\'explication', async () => {
      const lone = registeredPlayer({ id: 'c', pseudo: 'Carl', isAdmin: true, permissions: ['players.admin'] });
      const r = await render('c', { players: [bob, lone], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      expect(switchOf(r.element, 'players.admin')?.disabled).toBe(true);
      expect(r.element.querySelector('[data-testid="permission-locked"]')).not.toBeNull();
    });

    it('avec deux admins, chacun peut perdre son droit', async () => {
      const lone = registeredPlayer({ id: 'b', pseudo: 'Bob', isAdmin: true, permissions: ['players.admin'] });
      const second = registeredPlayer({ id: 'c', pseudo: 'Carol', isAdmin: true, permissions: ['players.admin'] });
      const r = await render('b', { players: [alice, lone, second], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      expect(switchOf(r.element, 'players.admin')?.disabled).toBe(false);
      expect(r.element.querySelector('[data-testid="permission-locked"]')).toBeNull();
    });

    it('affiche l\'erreur de l\'API et laisse l\'interrupteur éteint', async () => {
      const r = await render('b', { api: { setPermission: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });

      switchOf(r.element)!.click();
      await r.settle();

      expect(r.element.querySelector('[data-testid="permission-error"] [role="alert"]')).not.toBeNull();
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('false');
    });
  });

  describe('remise à zéro du pseudo', () => {
    it('demande confirmation, puis montre le pseudo neutre de la liste relue', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([alice, bob]))
        .mockResolvedValueOnce(playersPage([alice, registeredPlayer({ id: 'b', pseudo: 'Joueur4242', email: 'bob@test.fr' })]));
      const { element, settle } = await render('b', { api: { history: vi.fn(async () => []), list } });
      (element.querySelector('[data-testid="pseudo-reset-open"]') as HTMLElement).click();
      await settle();
      expect(api.resetPseudo).not.toHaveBeenCalled();
      (element.querySelector('[data-testid="confirm-pseudo-reset"]') as HTMLElement).click();
      await settle();
      expect(api.resetPseudo).toHaveBeenCalledWith('b');
      expect(element.querySelector('[data-testid="player-pseudo"]')?.textContent).toBe('Joueur4242');
    });

    it('affiche le refus de l\'API', async () => {
      const { element, settle } = await render('b', { api: { history: vi.fn(async () => []), resetPseudo: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      (element.querySelector('[data-testid="pseudo-reset-open"]') as HTMLElement).click();
      await settle();
      (element.querySelector('[data-testid="confirm-pseudo-reset"]') as HTMLElement).click();
      await settle();
      expect(element.querySelector('[data-testid="pseudo-reset-error"]')).not.toBeNull();
    });
  });

  describe('notifications', () => {
    const notified = registeredPlayer({ id: 'n', pseudo: 'Nina', notifications: { devices: ['Safari · iPhone'] } });

    it('l\'essai part et son issue s\'affiche ; réinitialiser demande confirmation, un refus se dit dans la carte', async () => {
      const { find, settle, notifications } = await render('n', { players: [alice, notified] });
      find('notification-test')!.click();
      await settle();
      expect(notifications.sendTest).toHaveBeenCalledWith('n');
      expect(find('notification-result')).not.toBeNull();

      modalConfirm.mockResolvedValueOnce(false);
      find('notification-reset')!.click();
      await settle();
      expect(notifications.reset).not.toHaveBeenCalled();

      notifications.reset.mockRejectedValueOnce(problem(500, 'common.unexpected'));
      find('notification-reset')!.click();
      await settle();
      expect(find('player-account')?.querySelector('[role="alert"]')).not.toBeNull();
    });
  });

  describe('contributions', () => {
    const lucas = registeredPlayer({ id: 'l', pseudo: 'Lucas', permissions: ['catalogue.contribute'] });

    it('un compte qui peut proposer a sa carte, et le détail de ses propositions', async () => {
      const { find, element, openDetail } = await render('l', { players: [alice, lucas] });
      expect(catalogue.getContributor).toHaveBeenCalledWith('l');
      expect(find('figure-proposed')?.querySelector('dd')?.textContent).toBe(String(contributor().proposed));
      // Les clés, au pluriel et au singulier, sont construites : rien d'autre ne dirait qu'il en manque une.
      for (const label of Array.from(element.querySelectorAll('dt')).map(dt => dt.textContent!.replace(/One$/, ''))) {
        for (const key of [label, `${label}One`]) expect(isTranslated(key), key).toEqual({ fr: true, en: true });
      }
      await openDetail('card-contributions');
      expect(element.querySelectorAll('[data-testid="player-contributions"] [data-testid="contribution"]')).toHaveLength(3);
    });

    it('sans le droit, pas de carte et rien n\'est lu', async () => {
      const { find } = await render('a', { players: [alice, lucas] });
      expect(find('card-contributions')).toBeNull();
      expect(catalogue.getContributor).not.toHaveBeenCalled();
    });

    it('une lecture en échec se dit dans la carte, le reste de la page tient', async () => {
      const { find } = await render('l', { players: [alice, lucas], catalogue: { getContributor: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) } });
      expect(find('figures-error')).not.toBeNull();
      expect(find('player-facts')).not.toBeNull();
    });
  });
});

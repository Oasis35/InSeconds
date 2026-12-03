import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import {
  FakeAdminPlayersApi, TESTER, fakeAdminPlayersApi, playerGame, provideAdminPlayersApiFake, registeredPlayer, playersPage,
} from '../../data-access/testing/fake-admin-players-api';
import { FakeCatalogueApi, contributor, fakeCatalogueApi, problem, provideCatalogueApiFake } from '../../data-access/testing/fake-catalogue-api';
import { RegisteredPlayer } from '../../domain/registered-player';
import { PlayersPage } from './players.page';

describe('PlayersPage', () => {
  const alice = registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true });
  const bob = registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr', lastSeenAt: null });

  let api: FakeAdminPlayersApi;
  let catalogue: FakeCatalogueApi;
  let router: { navigate: ReturnType<typeof vi.fn> };
  let location: { back: ReturnType<typeof vi.fn> };
  let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
  const modalConfirm = vi.fn<(data: unknown) => Promise<boolean>>(() => Promise.resolve(true));

  beforeEach(() => modalConfirm.mockClear());

  async function render(options: {
    players?: RegisteredPlayer[]; returnRate?: number | null; api?: Partial<FakeAdminPlayersApi>; catalogue?: Partial<FakeCatalogueApi>; wide?: boolean; query?: Record<string, string>;
  } = {}) {
    catalogue = fakeCatalogueApi(options.catalogue);
    api = fakeAdminPlayersApi({ list: vi.fn(async () => playersPage(options.players ?? [alice, bob], options.returnRate ?? null)), ...options.api });
    // Le routeur de test applique `?joueur=` à l'adresse, comme le vrai : la page le relit par `queryParamMap`.
    const query = new Map(Object.entries(options.query ?? {}));
    params$ = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    router = {
      navigate: vi.fn(async (_commands: unknown, extras: { queryParams?: Record<string, unknown> }) => {
        if (extras.queryParams && 'joueur' in extras.queryParams) {
          const value = extras.queryParams['joueur'];
          if (value === null) query.delete('joueur'); else query.set('joueur', String(value));
          params$.next(convertToParamMap(Object.fromEntries(query)));
        }
        return true;
      }),
    };
    location = { back: vi.fn(() => { query.delete('joueur'); params$.next(convertToParamMap(Object.fromEntries(query))); }) };
    TestBed.configureTestingModule({ providers: [
      provideTranslateService(), provideAdminPlayersApiFake(api), provideCatalogueApiFake(catalogue), { provide: ModalService, useValue: { confirm: modalConfirm } },
      { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
      { provide: Router, useValue: router }, { provide: Location, useValue: location },
      { provide: ActivatedRoute, useValue: { queryParamMap: params$, snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
    ] });
    const fixture = TestBed.createComponent(PlayersPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await flushMicrotasks();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const rows = () => element.querySelectorAll('[data-testid="registered-player"]');
    /** Ouvre la feuille d'un compte par son pseudo, comme au clic. */
    const openPlayer = async (index: number) => {
      (rows()[index].querySelector('[data-testid="open-player"]') as HTMLButtonElement).click();
      await settle();
    };
    return { fixture, element, settle, rows, openPlayer };
  }

  const switchOf = (element: HTMLElement, key = 'players.tester') =>
    element.querySelector(`[data-testid="permission-switch"][data-permission="${key}"]`) as HTMLButtonElement | null;

  it('charge la liste à l\'ouverture et affiche une ligne par compte, avec le badge Admin', async () => {
    const { rows } = await render();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('a•••@example.com');
    expect(rows()[0].textContent).not.toContain('alice@example.com');
    expect(rows()[0].textContent).toContain('admin.players.adminBadge');
    expect(rows()[1].textContent).toContain('admin.players.neverSeen');
  });

  it('montre la date d\'inscription de chaque compte', async () => {
    const { rows } = await render({ players: [registeredPlayer({ id: 'a', createdAt: '2026-11-28T10:00:00Z' })] });
    expect(rows()[0].querySelector('[data-testid="player-created"]')?.textContent).toContain('28/11/2026');
  });

  it('pendant le chargement : un état de chargement, ni « (0) » ni liste vide', async () => {
    let release!: () => void;
    const { element, fixture, settle } = await render({
      api: { list: vi.fn(() => new Promise(resolve => { release = () => resolve(playersPage([alice, bob])); })) },
    });
    expect(element.querySelector('[data-testid="players-loading"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="admin-empty-state"]')).toBeNull();
    expect(element.querySelector('[data-testid="players-filters"]')).toBeNull();
    expect(element.textContent).not.toContain('(0)');

    release();
    await settle();
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="players-loading"]')).toBeNull();
    expect(element.querySelector('[data-testid="players-filters"]')?.textContent).toContain('admin.players.totalCount');
  });

  it('en haut, les séries en cours des comptes et la part revenue le lendemain', async () => {
    const { element } = await render({ players: [registeredPlayer({ id: 'a', currentStreak: 1 }), registeredPlayer({ id: 'b', currentStreak: 9 })], returnRate: 48 });

    expect(element.querySelector('[data-testid="players-loyalty"]')?.textContent).toContain('2');
    expect(element.querySelector('[data-testid="streak-long"]')?.textContent).toContain('1');
    expect(element.querySelector('[data-testid="next-day-return"]')?.textContent).toContain('48 %');
  });

  it('un compteur de séries filtre la liste, « Tous les comptes » la rend', async () => {
    const { element, settle, rows } = await render({ players: [registeredPlayer({ id: 'a', currentStreak: 1 }), registeredPlayer({ id: 'b', currentStreak: 9 })] });
    const click = (id: string) => (element.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement).click();

    click('streak-long');
    await settle();
    expect(rows()).toHaveLength(1);
    expect(element.querySelector('[data-testid="streak-long"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(element.querySelector('[data-testid="count-filter-all"]')?.getAttribute('aria-pressed')).toBe('false');

    click('streak-clear');
    await settle();
    expect(rows()).toHaveLength(2);
    expect(element.querySelector('[data-testid="streak-clear"]')).toBeNull();
  });

  describe('pastilles-compteurs et tri', () => {
    const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
    const fresh = registeredPlayer({ id: 'f', pseudo: 'Fresh', createdAt: daysAgo(1) });
    const old = registeredPlayer({ id: 'o', pseudo: 'Old', createdAt: daysAgo(60), permissions: ['players.tester'] });
    const click = (element: HTMLElement, id: string) => (element.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement).click();

    it('« Contributeurs » filtre la liste sur le droit de proposer des morceaux', async () => {
      const lucas = registeredPlayer({ id: 'l', pseudo: 'Lucas', permissions: ['catalogue.contribute'] });
      const { element, settle, rows } = await render({ players: [old, lucas] });
      expect(element.querySelector('[data-testid="count-filter-contributors"]')?.textContent).toContain('admin.players.contributorCount');

      click(element, 'count-filter-contributors');
      await settle();

      expect(rows()).toHaveLength(1);
      expect(rows()[0].textContent).toContain('Lucas');
    });

    it('« Récents » et « Testeurs » filtrent la liste, « Tous » la rend', async () => {
      const { element, settle, rows } = await render({ players: [old, fresh] });
      expect(element.querySelector('[data-testid="count-filter-all"]')?.getAttribute('aria-pressed')).toBe('true');

      click(element, 'count-filter-recent');
      await settle();
      expect(rows()).toHaveLength(1);
      expect(rows()[0].textContent).toContain('Fresh');
      expect(element.querySelector('[data-testid="count-filter-recent"]')?.getAttribute('aria-pressed')).toBe('true');

      click(element, 'count-filter-testers');
      await settle();
      expect(rows()).toHaveLength(1);
      expect(rows()[0].textContent).toContain('Old');

      click(element, 'count-filter-all');
      await settle();
      expect(rows()).toHaveLength(2);
    });

    it('le tri « inscrits récemment » met le dernier arrivé en tête, y compris par l\'en-tête de colonne', async () => {
      const { element, settle, rows } = await render({ players: [old, fresh] });
      expect(rows()[0].textContent).toContain('Old');

      click(element, 'sort-created');
      await settle();
      expect(rows()[0].textContent).toContain('Fresh');
      expect(element.querySelector('th[aria-sort]')?.getAttribute('aria-sort')).toBe('descending');

      click(element, 'sort-created-column');
      await settle();
      expect(rows()[0].textContent).toContain('Old');
    });

    it('sans résultat, un état vide propose d\'effacer les filtres', async () => {
      const { element, settle, rows } = await render({ players: [old] });
      click(element, 'count-filter-testers');
      const input = element.querySelector('#players-filter-text') as HTMLInputElement;
      input.value = 'zzz';
      input.dispatchEvent(new Event('input'));
      await settle();
      expect(rows()).toHaveLength(0);
      expect(element.querySelector('[data-testid="admin-empty-state"]')?.textContent).toContain('admin.players.noMatch');

      click(element, 'admin-empty-action');
      await settle();
      expect(rows()).toHaveLength(1);
      expect(input.value).toBe('');
    });
  });

  it('affiche l\'état vide', async () => {
    const { element } = await render({ players: [] });
    expect(element.querySelector('[data-testid="admin-empty-state"]')?.textContent).toContain('admin.players.empty');
    expect(element.querySelector('[data-testid="players-filters"]')).toBeNull();
  });

  it('affiche l\'erreur de chargement avec « Réessayer », qui relit la liste', async () => {
    const list = vi.fn()
      .mockRejectedValueOnce(problem(500, 'common.unexpected'))
      .mockResolvedValueOnce(playersPage([alice, bob]));
    const { element, settle, rows } = await render({ api: { list } });
    expect(element.querySelector('[data-testid="admin-load-error"] [role="alert"]')).not.toBeNull();
    expect(rows()).toHaveLength(0);

    (element.querySelector('[data-testid="admin-retry"]') as HTMLButtonElement).click();
    await settle();

    expect(list).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-testid="admin-load-error"]')).toBeNull();
    expect(rows()).toHaveLength(2);
  });

  it('affiche l\'email complet au clic, puis le masque de nouveau, sans ouvrir la feuille', async () => {
    const { element, settle, rows } = await render();
    const email = rows()[1].querySelector('[data-testid="player-email"]') as HTMLButtonElement;
    expect(email.textContent?.trim()).toBe('b•••@test.fr');

    email.click();
    await settle();
    expect(email.textContent?.trim()).toBe('bob@test.fr');
    expect(email.getAttribute('aria-pressed')).toBe('true');
    expect(rows()[0].textContent).not.toContain('alice@example.com');
    expect(element.querySelector('app-admin-detail')).toBeNull();

    email.click();
    await settle();
    expect(email.textContent?.trim()).toBe('b•••@test.fr');
  });

  it('filtre par pseudo ou email', async () => {
    const { element, settle, rows } = await render();
    const input = element.querySelector('#players-filter-text') as HTMLInputElement;
    input.value = 'bob@';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toHaveLength(1);

    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(element.textContent).toContain('admin.players.noMatch');
  });

  describe('feuille de détail', () => {
    it('s\'ouvre sur un compte, lit son historique et pose son identifiant dans l\'adresse', async () => {
      const { element, openPlayer } = await render({ api: { history: vi.fn(async () => [playerGame()]) } });
      expect(element.querySelector('app-admin-detail')).toBeNull();

      await openPlayer(0);

      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { joueur: 'a' }, replaceUrl: false }));
      expect(api.history).toHaveBeenCalledWith('a');
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Alice');
      const history = element.querySelector('[data-testid="player-history"]');
      expect(history?.textContent).toContain('admin.players.status.Completed');
      expect(history?.textContent).toContain('3200');
    });

    it('s\'ouvre depuis un lien (`?joueur=`) sans clic', async () => {
      const { element } = await render({ query: { joueur: 'b' } });
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Bob');
      expect(api.history).toHaveBeenCalledWith('b');
    });

    it('passer d\'un compte à l\'autre remplace l\'adresse, un seul compte est ouvert', async () => {
      const { element, openPlayer } = await render();
      await openPlayer(0);
      await openPlayer(1);

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { joueur: 'b' }, replaceUrl: true }));
      expect(element.querySelectorAll('app-admin-detail')).toHaveLength(1);
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Bob');
    });

    it('la croix revient en arrière quand la page a ouvert la feuille, et la referme', async () => {
      const { element, settle, openPlayer } = await render();
      await openPlayer(0);

      (element.querySelector('[data-testid="admin-detail-close"]') as HTMLButtonElement).click();
      await settle();

      expect(location.back).toHaveBeenCalledTimes(1);
      expect(element.querySelector('app-admin-detail')).toBeNull();
    });

    it('un identifiant inconnu (compte effacé, lien périmé) referme la feuille', async () => {
      const { element, settle } = await render({ query: { joueur: 'inconnu' } });
      await settle();
      expect(element.querySelector('app-admin-detail')).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { joueur: null } }));
    });

    it('sur PC la liste reste visible à côté, la page se rétrécit de la largeur du panneau', async () => {
      const { element, fixture, openPlayer } = await render();
      const section = element.querySelector('[data-testid="admin-players-page"]') as HTMLElement;
      expect(section.style.paddingRight).toBe('');

      await openPlayer(0);
      fixture.detectChanges();

      expect(section.style.paddingRight).toBe('27rem');
      expect(element.querySelector('app-admin-detail [role="complementary"]')).not.toBeNull();
      expect(element.querySelectorAll('[data-testid="registered-player"]')).toHaveLength(2);
    });

    it('affiche l\'erreur quand l\'historique ne se lit pas', async () => {
      const { element, openPlayer } = await render({ api: { history: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      await openPlayer(0);
      expect(element.querySelector('[data-testid="player-history"]')?.textContent).toContain('admin.players.historyError');
    });
  });

  describe('droits', () => {
    const SENSITIVE = { key: 'players.admin', sensitive: true, grantable: false };

    it('montre les droits de chaque compte en pastilles, lus avec la liste, une seule fois', async () => {
      const carol = registeredPlayer({ id: 'c', pseudo: 'Carol', permissions: ['players.tester'] });
      const r = await render({ players: [alice, bob, carol] });
      expect(api.listPermissionDefinitions).toHaveBeenCalledTimes(1);
      expect(r.rows()[0].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(0);
      expect(r.rows()[2].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);
    });

    it('les interrupteurs n\'apparaissent que dans la feuille', async () => {
      const r = await render();
      expect(switchOf(r.element)).toBeNull();

      await r.openPlayer(1);

      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('false');
    });

    it('un admin n\'a aucun droit d\'office : il se donne et se retire le droit comme un autre compte', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: ['players.tester'] }), bob]))
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: [] }), bob]))
        .mockResolvedValueOnce(playersPage([registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: ['players.tester'] }), bob]));
      const r = await render({ api: { list } });
      await r.openPlayer(0);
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
      const r = await render({ api: { list } });
      await r.openPlayer(1);

      switchOf(r.element)!.click();
      await r.settle();

      expect(modalConfirm).not.toHaveBeenCalled();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
      expect(list).toHaveBeenCalledTimes(2);
      expect(r.rows()[1].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('true');
    });

    it('un droit sensible demande confirmation : refusée, rien n\'est envoyé ; acceptée, le droit part', async () => {
      const r = await render({ players: [alice, registeredPlayer({ id: 'b', pseudo: 'Bob', permissions: ['players.admin'] })], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await r.openPlayer(1);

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
      const r = await render({ api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await r.openPlayer(1);
      expect(switchOf(r.element, 'players.admin')).toBeNull();
    });

    it('le seul admin ne peut pas se retirer le droit : interrupteur désactivé, avec l\'explication', async () => {
      const lone = registeredPlayer({ id: 'c', pseudo: 'Carl', isAdmin: true, permissions: ['players.admin'] });
      const r = await render({ players: [bob, lone], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await r.openPlayer(1);
      expect(switchOf(r.element, 'players.admin')?.disabled).toBe(true);
      expect(r.element.querySelector('[data-testid="permission-locked"]')).not.toBeNull();
    });

    it('avec deux admins, chacun peut perdre son droit', async () => {
      const lone = registeredPlayer({ id: 'b', pseudo: 'Bob', isAdmin: true, permissions: ['players.admin'] });
      const second = registeredPlayer({ id: 'c', pseudo: 'Carol', isAdmin: true, permissions: ['players.admin'] });
      const r = await render({ players: [alice, lone, second], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await r.openPlayer(1);
      expect(switchOf(r.element, 'players.admin')?.disabled).toBe(false);
      expect(r.element.querySelector('[data-testid="permission-locked"]')).toBeNull();
    });

    it('affiche l\'erreur de l\'API dans la feuille et laisse l\'interrupteur éteint', async () => {
      const r = await render({ api: { setPermission: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      await r.openPlayer(1);

      switchOf(r.element)!.click();
      await r.settle();

      expect(r.element.querySelector('app-admin-detail [data-testid="permission-error"] [role="alert"]')).not.toBeNull();
      expect(switchOf(r.element)?.getAttribute('aria-checked')).toBe('false');
    });
  });

  describe('remise à zéro du pseudo', () => {
    it('demande confirmation, puis montre le pseudo neutre de la liste relue', async () => {
      const list = vi.fn()
        .mockResolvedValueOnce(playersPage([alice, bob]))
        .mockResolvedValueOnce(playersPage([alice, registeredPlayer({ id: 'b', pseudo: 'Joueur4242', email: 'bob@test.fr' })]));
      const { element, settle, rows, openPlayer } = await render({ api: { history: vi.fn(async () => []), list } });
      await openPlayer(1);
      (element.querySelector('[data-testid="pseudo-reset-open"]') as HTMLElement).click();
      await settle();
      expect(api.resetPseudo).not.toHaveBeenCalled();
      (element.querySelector('[data-testid="confirm-pseudo-reset"]') as HTMLElement).click();
      await settle();
      expect(api.resetPseudo).toHaveBeenCalledWith('b');
      expect(rows()[1].textContent).toContain('Joueur4242');
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Joueur4242');
    });

    it('affiche le refus de l\'API', async () => {
      const { element, settle, openPlayer } = await render({ api: { history: vi.fn(async () => []), resetPseudo: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      await openPlayer(1);
      (element.querySelector('[data-testid="pseudo-reset-open"]') as HTMLElement).click();
      await settle();
      (element.querySelector('[data-testid="confirm-pseudo-reset"]') as HTMLElement).click();
      await settle();
      expect(element.querySelector('[data-testid="pseudo-reset-error"]')).not.toBeNull();
    });
  });

  describe('sur téléphone', () => {
    it('affiche une carte par compte, sans l\'email, avec la date d\'inscription', async () => {
      const { element, rows } = await render({ wide: false });
      expect(element.querySelector('table')).toBeNull();
      expect(rows()).toHaveLength(2);
      expect(rows()[0].tagName).toBe('LI');
      expect(rows()[0].textContent).toContain('Alice');
      expect(rows()[0].textContent).not.toContain('example.com');
      expect(rows()[0].querySelector('[data-testid="player-summary"]')?.textContent).toContain('admin.players.createdOn');
      expect(rows()[1].textContent).toContain('admin.players.neverSeen');
    });

    it('ouvre la feuille plein écran (dialogue modal) au toucher de la carte', async () => {
      const { element, settle, rows } = await render({ wide: false, api: { history: vi.fn(async () => [playerGame()]) } });
      rows()[0].dispatchEvent(new Event('click'));
      await settle();
      const sheet = element.querySelector('[data-testid="admin-detail"]') as HTMLElement;
      expect(sheet.getAttribute('role')).toBe('dialog');
      expect(sheet.getAttribute('aria-modal')).toBe('true');
      expect(api.history).toHaveBeenCalledWith('a');
      expect(element.querySelector('[data-testid="player-history"]')?.textContent).toContain('3200');
    });

    it('donne un droit depuis la feuille', async () => {
      const { settle, openPlayer, element } = await render({ wide: false });
      await openPlayer(1);
      (element.querySelector('[data-testid="permission-switch"]') as HTMLButtonElement).click();
      await settle();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
    });
  });

  describe('contributions d\'un compte', () => {
    const lucas = registeredPlayer({ id: 'l', pseudo: 'Lucas', permissions: ['catalogue.contribute'] });

    it('montre la section et lit la fiche pour un compte qui peut proposer', async () => {
      const { element, settle, openPlayer } = await render({ players: [alice, lucas] });

      await openPlayer(1);

      expect(catalogue.getContributor).toHaveBeenCalledWith('l');
      const section = element.querySelector('[data-testid="player-contributions"]');
      expect(section?.querySelector('[data-testid="contributions-proposed"]')?.textContent).toContain(String(contributor().proposed));
      expect(section?.querySelectorAll('[data-testid="contribution"]')).toHaveLength(3);
    });

    it('n\'en montre pas, et ne lit rien, pour un compte sans le droit', async () => {
      const { element, settle, openPlayer } = await render({ players: [alice, lucas] });

      await openPlayer(0);

      expect(element.querySelector('[data-testid="player-contributions"]')).toBeNull();
      expect(catalogue.getContributor).not.toHaveBeenCalled();
    });

    it('dit que la lecture a échoué sans casser la feuille', async () => {
      const { element, settle, openPlayer } = await render({ players: [alice, lucas], catalogue: { getContributor: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) } });

      await openPlayer(1);

      expect(element.querySelector('[data-testid="contributions-error"]')).not.toBeNull();
      expect(element.querySelector('[data-testid="player-facts"]')).not.toBeNull();
    });
  });
});

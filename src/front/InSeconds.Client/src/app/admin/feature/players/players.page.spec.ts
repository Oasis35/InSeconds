import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { flushMicrotasks } from '../../../core/testing/settle';
import {
  FakeAdminPlayersApi, fakeAdminPlayersApi, provideAdminPlayersApiFake, registeredPlayer, playersPage,
} from '../../data-access/testing/fake-admin-players-api';
import { fakeCatalogueApi, problem, provideCatalogueApiFake } from '../../data-access/testing/fake-catalogue-api';
import { AdminPlayersStore } from '../../data-access/players.store';
import { RegisteredPlayer } from '../../domain/registered-player';
import { PlayersPage } from './players.page';

describe('PlayersPage', () => {
  const alice = registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true });
  const bob = registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr', lastSeenAt: null });

  let api: FakeAdminPlayersApi;
  let router: { navigate: ReturnType<typeof vi.fn> };
  async function render(options: {
    players?: RegisteredPlayer[]; returnRate?: number | null; api?: Partial<FakeAdminPlayersApi>; wide?: boolean;
  } = {}) {
    api = fakeAdminPlayersApi({ list: vi.fn(async () => playersPage(options.players ?? [alice, bob], options.returnRate ?? null)), ...options.api });
    router = { navigate: vi.fn(async () => true) };
    TestBed.configureTestingModule({ providers: [
      provideTranslateService(), provideAdminPlayersApiFake(api), provideCatalogueApiFake(fakeCatalogueApi()), AdminPlayersStore,
      { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
      { provide: Router, useValue: router },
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
    /** Choisit un compte par son pseudo, comme au clic. */
    const openPlayer = async (index: number) => {
      (rows()[index].querySelector('[data-testid="open-player"]') as HTMLButtonElement).click();
      await settle();
    };
    return { fixture, element, settle, rows, openPlayer };
  }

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

  it('affiche l\'email complet au clic, puis le masque de nouveau, sans ouvrir le compte', async () => {
    const { element, settle, rows } = await render();
    const email = rows()[1].querySelector('[data-testid="player-email"]') as HTMLButtonElement;
    expect(email.textContent?.trim()).toBe('b•••@test.fr');

    email.click();
    await settle();
    expect(email.textContent?.trim()).toBe('bob@test.fr');
    expect(email.getAttribute('aria-pressed')).toBe('true');
    expect(rows()[0].textContent).not.toContain('alice@example.com');
    expect(router.navigate).not.toHaveBeenCalled();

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

  it('choisir un compte mène à sa page', async () => {
    const { openPlayer } = await render();
    await openPlayer(1);
    expect(router.navigate).toHaveBeenCalledWith(['/admin/joueurs', 'b']);
  });

  it('montre les droits de chaque compte en pastilles, lus avec la liste, une seule fois ; les interrupteurs sont sur sa page', async () => {
    const carol = registeredPlayer({ id: 'c', pseudo: 'Carol', permissions: ['players.tester'] });
    const { element, rows } = await render({ players: [alice, bob, carol] });
    expect(api.listPermissionDefinitions).toHaveBeenCalledTimes(1);
    expect(rows()[0].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(0);
    expect(rows()[2].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);
    expect(element.querySelector('[role="switch"]')).toBeNull();
  });

  it('revenir à la liste (la page du joueur partage son store) garde les filtres et relit les comptes sans la vider', async () => {
    const { fixture, element, settle } = await render();
    const input = element.querySelector('#players-filter-text') as HTMLInputElement;
    input.value = 'bob';
    input.dispatchEvent(new Event('input'));
    await settle();
    fixture.destroy();

    const again = TestBed.createComponent(PlayersPage);
    again.detectChanges();
    const back = again.nativeElement as HTMLElement;
    expect(back.querySelector<HTMLInputElement>('#players-filter-text')?.value).toBe('bob');
    expect(back.querySelectorAll('[data-testid="registered-player"]')).toHaveLength(1);
    expect(api.list).toHaveBeenCalledTimes(2);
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

    it('toucher la carte mène à la page du compte', async () => {
      const { settle, rows } = await render({ wide: false });
      rows()[0].dispatchEvent(new Event('click'));
      await settle();
      expect(router.navigate).toHaveBeenCalledWith(['/admin/joueurs', 'a']);
    });
  });
});

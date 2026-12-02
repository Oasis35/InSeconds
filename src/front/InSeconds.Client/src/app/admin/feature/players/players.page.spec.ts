import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import {
  FakeAdminPlayersApi, TESTER, fakeAdminPlayersApi, playerGame, provideAdminPlayersApiFake, registeredPlayer, playersPage,
} from '../../data-access/testing/fake-admin-players-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { RegisteredPlayer } from '../../domain/registered-player';
import { PlayersPage } from './players.page';
import { flushMicrotasks } from '../../../core/testing/settle';

describe('PlayersPage', () => {
  const alice = registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true });
  const bob = registeredPlayer({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr', lastSeenAt: null });

  let api: FakeAdminPlayersApi;
  const modalConfirm = vi.fn<(data: unknown) => Promise<boolean>>(() => Promise.resolve(true));

  beforeEach(() => modalConfirm.mockClear());

  async function render(options: { players?: RegisteredPlayer[]; returnRate?: number | null; api?: Partial<FakeAdminPlayersApi>; wide?: boolean } = {}) {
    api = fakeAdminPlayersApi({ list: vi.fn(async () => playersPage(options.players ?? [alice, bob], options.returnRate ?? null)), ...options.api });
    TestBed.configureTestingModule({ providers: [
      provideTranslateService(), provideAdminPlayersApiFake(api), { provide: ModalService, useValue: { confirm: modalConfirm } }, { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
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
    return { fixture, element, settle, rows: () => element.querySelectorAll('[data-testid="registered-player"]') };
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

    click('streak-clear');
    await settle();
    expect(rows()).toHaveLength(2);
    expect(element.querySelector('[data-testid="streak-clear"]')).toBeNull();
  });

  it('affiche l\'état vide', async () => {
    const { element } = await render({ players: [] });
    expect(element.textContent).toContain('admin.players.empty');
  });

  it('affiche l\'erreur de chargement', async () => {
    const { element } = await render({ api: { list: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) } });
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
  });

  it('affiche l\'email complet au clic, puis le masque de nouveau', async () => {
    const { settle, rows } = await render();
    const email = rows()[1].querySelector('[data-testid="player-email"]') as HTMLButtonElement;
    expect(email.textContent?.trim()).toBe('b•••@test.fr');

    email.click();
    await settle();
    expect(email.textContent?.trim()).toBe('bob@test.fr');
    expect(email.getAttribute('aria-pressed')).toBe('true');
    expect(rows()[0].textContent).not.toContain('alice@example.com');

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

  it('déplie l\'historique d\'un joueur puis le replie', async () => {
    const { element, settle, rows } = await render({ api: { history: vi.fn(async () => [playerGame()]) } });
    const button = rows()[0].querySelector('button') as HTMLButtonElement;

    button.click();
    await settle();
    expect(api.history).toHaveBeenCalledWith('a');
    const history = element.querySelector('[data-testid="player-history"]');
    expect(history?.textContent).toContain('admin.players.status.Completed');
    expect(history?.textContent).toContain('3200');

    button.click();
    await settle();
    expect(element.querySelector('[data-testid="player-history"]')).toBeNull();
  });

  it('une seule ligne dépliée à la fois', async () => {
    const { element, settle, rows } = await render();
    (rows()[0].querySelector('button') as HTMLButtonElement).click();
    await settle();
    (rows()[1].querySelector('button') as HTMLButtonElement).click();
    await settle();
    expect(element.querySelectorAll('[data-testid="player-history"]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="player-history"]')?.id).toBe('player-history-b');
  });

  it('affiche l\'erreur quand l\'historique ne se lit pas', async () => {
    const { element, settle, rows } = await render({
      api: { history: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) },
    });
    (rows()[0].querySelector('button') as HTMLButtonElement).click();
    await settle();
    expect(element.querySelector('[data-testid="player-history"]')?.textContent).toContain('admin.players.historyError');
  });

  describe('droits', () => {
    const openRow = async (r: Awaited<ReturnType<typeof render>>, index: number) => {
      (r.rows()[index].querySelector('button') as HTMLButtonElement).click();
      await r.settle();
    };
    const switchOf = (r: Awaited<ReturnType<typeof render>>, key = 'players.tester') =>
      r.element.querySelector(`[data-testid="permission-switch"][data-permission="${key}"]`) as HTMLButtonElement | null;
    const SENSITIVE = { key: 'players.admin', sensitive: true, grantable: false };

    it('montre les droits de chaque compte en pastilles, lus avec la liste, une seule fois', async () => {
      const carol = registeredPlayer({ id: 'c', pseudo: 'Carol', permissions: ['players.tester'] });
      const r = await render({ players: [alice, bob, carol] });
      expect(api.listPermissionDefinitions).toHaveBeenCalledTimes(1);
      expect(r.rows()[0].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(0);
      expect(r.rows()[2].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);
    });

    it('les interrupteurs n\'apparaissent que dans la zone dépliée', async () => {
      const r = await render();
      expect(switchOf(r)).toBeNull();

      await openRow(r, 1);

      expect(switchOf(r)?.getAttribute('aria-checked')).toBe('false');
    });

    it('un admin n\'a aucun droit d\'office : il se donne et se retire le droit comme un autre compte', async () => {
      const r = await render({ players: [registeredPlayer({ id: 'a', pseudo: 'Alice', isAdmin: true, permissions: ['players.tester'] }), bob] });
      await openRow(r, 0);
      expect(switchOf(r)?.getAttribute('aria-checked')).toBe('true');

      switchOf(r)!.click();
      await r.settle();
      expect(api.setPermission).toHaveBeenCalledWith('a', 'players.tester', false);
      expect(switchOf(r)?.getAttribute('aria-checked')).toBe('false');

      switchOf(r)!.click();
      await r.settle();
      expect(api.setPermission).toHaveBeenLastCalledWith('a', 'players.tester', true);
      expect(switchOf(r)?.getAttribute('aria-checked')).toBe('true');
    });

    it('donne un droit au clic, sans confirmation pour un droit ordinaire', async () => {
      const r = await render();
      await openRow(r, 1);

      switchOf(r)!.click();
      await r.settle();

      expect(modalConfirm).not.toHaveBeenCalled();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
      expect(r.rows()[1].querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);
    });

    it('un droit sensible demande confirmation : refusée, rien n\'est envoyé ; acceptée, le droit part', async () => {
      const r = await render({ players: [alice, registeredPlayer({ id: 'b', pseudo: 'Bob', permissions: ['players.admin'] })], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await openRow(r, 1);

      modalConfirm.mockResolvedValueOnce(false);
      switchOf(r, 'players.admin')!.click();
      await r.settle();
      expect(modalConfirm).toHaveBeenCalledTimes(1);
      expect(modalConfirm.mock.calls[0][0]).toMatchObject({ tone: 'danger' });
      expect(api.setPermission).not.toHaveBeenCalled();

      modalConfirm.mockResolvedValueOnce(true);
      switchOf(r, 'players.admin')!.click();
      await r.settle();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.admin', false);
    });

    it('un droit que l\'écran ne donne pas ne se montre que pour qui l\'a', async () => {
      const r = await render({ api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await openRow(r, 1);
      expect(switchOf(r, 'players.admin')).toBeNull();
    });

    it('le seul admin ne peut pas se retirer le droit : interrupteur désactivé, avec l\'explication', async () => {
      const lone = registeredPlayer({ id: 'b', pseudo: 'Bob', isAdmin: true, permissions: ['players.admin'] });
      const r = await render({ players: [bob, lone], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await openRow(r, 1);
      expect(switchOf(r, 'players.admin')?.disabled).toBe(true);
      expect(r.element.querySelector('[data-testid="permission-locked"]')).not.toBeNull();
    });

    it('avec deux admins, chacun peut perdre son droit', async () => {
      const lone = registeredPlayer({ id: 'b', pseudo: 'Bob', isAdmin: true, permissions: ['players.admin'] });
      const second = registeredPlayer({ id: 'c', pseudo: 'Carol', isAdmin: true, permissions: ['players.admin'] });
      const r = await render({ players: [alice, lone, second], api: { listPermissionDefinitions: vi.fn(async () => [TESTER, SENSITIVE]) } });
      await openRow(r, 1);
      expect(switchOf(r, 'players.admin')?.disabled).toBe(false);
      expect(r.element.querySelector('[data-testid="permission-locked"]')).toBeNull();
    });

    it('affiche l\'erreur de l\'API et laisse l\'interrupteur éteint', async () => {
      const r = await render({ api: { setPermission: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      await openRow(r, 1);

      switchOf(r)!.click();
      await r.settle();

      expect(r.element.querySelector('[data-testid="permission-error"] [role="alert"]')).not.toBeNull();
      expect(switchOf(r)?.getAttribute('aria-checked')).toBe('false');
    });
  });

  describe('remise à zéro du pseudo', () => {
    it('demande confirmation, puis montre le pseudo neutre attribué', async () => {
      const { element, settle, rows } = await render({ api: { history: vi.fn(async () => []) } });
      (rows()[1].querySelector('button') as HTMLButtonElement).click();
      await settle();
      (element.querySelector('[data-testid="pseudo-reset-open"]') as HTMLElement).click();
      await settle();
      expect(api.resetPseudo).not.toHaveBeenCalled();
      (element.querySelector('[data-testid="confirm-pseudo-reset"]') as HTMLElement).click();
      await settle();
      expect(api.resetPseudo).toHaveBeenCalledWith('b');
      expect(rows()[1].textContent).toContain('Joueur4242');
    });

    it('affiche le refus de l\'API', async () => {
      const { element, settle, rows } = await render({ api: { history: vi.fn(async () => []), resetPseudo: vi.fn(() => Promise.reject(problem(404, 'common.not_found'))) } });
      (rows()[1].querySelector('button') as HTMLButtonElement).click();
      await settle();
      (element.querySelector('[data-testid="pseudo-reset-open"]') as HTMLElement).click();
      await settle();
      (element.querySelector('[data-testid="confirm-pseudo-reset"]') as HTMLElement).click();
      await settle();
      expect(element.querySelector('[data-testid="pseudo-reset-error"]')).not.toBeNull();
    });
  });

  describe('sur téléphone', () => {
    it('affiche une carte par compte, sans l\'email', async () => {
      const { element, rows } = await render({ wide: false });
      expect(element.querySelector('table')).toBeNull();
      expect(rows()).toHaveLength(2);
      expect(rows()[0].tagName).toBe('LI');
      expect(rows()[0].textContent).toContain('Alice');
      expect(rows()[0].textContent).not.toContain('example.com');
      expect(rows()[1].textContent).toContain('admin.players.neverSeen');
    });

    it('déplie l\'historique dans la carte', async () => {
      const { settle, rows } = await render({ wide: false, api: { history: vi.fn(async () => [playerGame()]) } });
      (rows()[0].querySelector('button') as HTMLButtonElement).click();
      await settle();
      expect(api.history).toHaveBeenCalledWith('a');
      expect(rows()[0].querySelector('[data-testid="player-history"]')?.textContent).toContain('3200');
    });

    it('donne un droit depuis la carte dépliée', async () => {
      const { settle, rows, element } = await render({ wide: false });
      (rows()[1].querySelector('button') as HTMLButtonElement).click();
      await settle();
      (element.querySelector('[data-testid="permission-switch"]') as HTMLButtonElement).click();
      await settle();
      expect(api.setPermission).toHaveBeenCalledWith('b', 'players.tester', true);
    });
  });
});

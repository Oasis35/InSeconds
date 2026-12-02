import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RegisteredPlayer } from '../../../domain/registered-player';
import { renderHost } from '../../testing/host';
import { PlayerRowComponent } from './player-row.component';

const base: RegisteredPlayer = {
  id: 'p-1', pseudo: 'Alice', email: 'alice@example.com', createdAt: '2026-10-01T08:00:00Z', lastSeenAt: '2026-11-20T09:30:00Z',
  gamesPlayed: 12, isAdmin: false, permissions: [], currentStreak: 0, streakFreezes: 0, streakProtected: false,
};

@Component({
  selector: 'app-test-host',
  imports: [PlayerRowComponent],
  template: `
    <table><tbody>
      <tr appPlayerRow [player]="player()" [open]="open()"
        (opened)="opens = opens + 1"></tr>
    </tbody></table>
  `,
})
class HostComponent {
  readonly player = signal<RegisteredPlayer>(base);
  readonly open = signal(false);
  opens = 0;
}

@Component({
  selector: 'app-test-two-rows',
  imports: [PlayerRowComponent],
  template: `
    <table><tbody>
      @for (p of players; track p.id) { <tr appPlayerRow [player]="p"></tr> }
    </tbody></table>
  `,
})
class TwoRowsHostComponent {
  readonly players: readonly RegisteredPlayer[] = [
    { ...base, id: 'p-1', email: 'alice@example.com' },
    { ...base, id: 'p-2', pseudo: 'Bob', email: 'bob@example.com' },
  ];
}

describe('PlayerRowComponent', () => {
  function render(player: Partial<RegisteredPlayer> = {}, inputs: { open?: boolean } = {}) {
    TestBed.resetTestingModule(); // un test peut monter plusieurs lignes : chaque rendu repart d'un module neuf
    const view = renderHost(HostComponent);
    view.host.player.set({ ...base, ...player });
    view.host.open.set(inputs.open ?? false);
    view.fixture.detectChanges();
    const row = view.element.querySelector<HTMLElement>('[data-testid="registered-player"]')!;
    const cells = Array.from(row.querySelectorAll('td'));
    const text = (cell: number) => cells[cell].textContent!.replace(/\s+/g, ' ').trim();
    return { ...view, row, cells, text, email: () => row.querySelector<HTMLButtonElement>('[data-testid="player-email"]'),
      chips: () => row.querySelectorAll('[data-testid="permission-chip"]'), openButton: () => row.querySelector<HTMLButtonElement>('[data-testid="open-player"]')! };
  }

  it('le pseudo, et un trait quand le compte n\'en a pas', () => {
    expect(render().text(0)).toContain('Alice');
    expect(render({ pseudo: null }).text(0)).toBe('-');
  });

  it('le badge Admin ne s\'affiche que pour un admin', () => {
    expect(render({ isAdmin: false }).text(0)).not.toContain('admin.players.adminBadge');
    expect(render({ isAdmin: true }).text(0)).toContain('admin.players.adminBadge');
  });

  describe('email', () => {
    it('masqué tant qu\'on ne clique pas dessus, puis en clair, puis masqué de nouveau', () => {
      const { email, fixture } = render();
      expect(email()!.textContent!.trim()).toBe('a•••@example.com');
      expect(email()!.getAttribute('aria-pressed')).toBe('false');
      expect(email()!.title).toBe('admin.players.emailReveal');

      email()!.click();
      fixture.detectChanges();
      expect(email()!.textContent!.trim()).toBe('alice@example.com');
      expect(email()!.getAttribute('aria-pressed')).toBe('true');
      expect(email()!.title).toBe('admin.players.emailHide');

      email()!.click();
      fixture.detectChanges();
      expect(email()!.textContent!.trim()).toBe('a•••@example.com');
    });

    it('jamais l\'adresse complète dans la page avant le clic', () => {
      // Ni dans le texte, ni dans un attribut (title, aria-label) : la page entière, balises comprises.
      expect(render().row.outerHTML).not.toContain('alice@example.com');
    });

    it('un compte sans adresse : un trait, aucun bouton', () => {
      const view = render({ email: null });
      expect(view.email()).toBeNull();
      expect(view.text(1)).toBe('-');
    });

    it('chaque ligne garde son propre état : révéler une adresse ne montre pas celle de la ligne d\'à côté', () => {
      TestBed.resetTestingModule();
      const { fixture, element } = renderHost(TwoRowsHostComponent);
      const emails = () => Array.from(element.querySelectorAll<HTMLButtonElement>('[data-testid="player-email"]'));

      emails()[0].click();
      fixture.detectChanges();

      expect(emails().map(button => button.textContent!.trim())).toEqual(['alice@example.com', 'b•••@example.com']);
    });
  });

  it("la date d'inscription, en jour/mois/année", () => {
    expect(render({ createdAt: '2026-10-01T08:00:00Z' }).text(2)).toBe('01/10/2026');
  });

  it('les parties, la série et les gels', () => {
    const { text } = render({ gamesPlayed: 12, currentStreak: 5, streakFreezes: 2 });

    expect(text(3)).toBe('12');
    expect(text(4)).toBe('5');
    expect(text(5)).toBe('2');
  });

  it('une série protégée par un gel le dit en infobulle, une série ordinaire non', () => {
    expect(render({ currentStreak: 3, streakProtected: true }).cells[4].title).toBe('admin.players.streakProtected');
    expect(render({ currentStreak: 3, streakProtected: false }).cells[4].title).toBe('');
  });

  it('la dernière visite, ou « jamais vu » quand il n\'y en a pas', () => {
    expect(render({ lastSeenAt: '2026-11-20T09:30:00Z' }).text(7)).toContain('admin.players.lastSeenAt');
    const never = render({ lastSeenAt: null }).text(7);
    expect(never).toContain('admin.players.neverSeen');
    expect(never).not.toContain('admin.players.lastSeenAt');
  });

  describe('feuille de détail', () => {
    it('le pseudo ouvre la feuille, et le clic ne remonte pas deux fois à la ligne', () => {
      const { openButton, host } = render({ id: 'p-9' });
      openButton().click();
      expect(host.opens).toBe(1);
    });

    it("la ligne entière ouvre la feuille à la souris, le clic sur l'email non", () => {
      const { row, host, email } = render();
      row.click();
      expect(host.opens).toBe(1);
      email()!.click();
      expect(host.opens).toBe(1);
    });

    it('la ligne dont la feuille est ouverte a un fond, le bouton le dit', () => {
      const closed = render({}, { open: false });
      expect(closed.openButton().getAttribute('aria-pressed')).toBe('false');
      expect(closed.row.style.background).toBe('');

      const open = render({}, { open: true });
      expect(open.openButton().getAttribute('aria-pressed')).toBe('true');
      expect(open.row.style.background).toContain('var(--bg-inactive)');
    });
  });

  describe('droits', () => {
    it('montre chaque droit en pastille, aucune pour un compte sans droit', () => {
      expect(render().chips()).toHaveLength(0);
      expect(render({ permissions: ['players.tester'] }).chips()).toHaveLength(1);
    });

    it('n\'a pas d\'interrupteur : ils sont dans la zone dépliée', () => {
      expect(render({ permissions: ['players.tester'] }).row.querySelector('[role="switch"]')).toBeNull();
    });
  });
});

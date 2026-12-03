import { Component, signal } from '@angular/core';
import { contributor } from '../../../data-access/testing/fake-catalogue-api';
import { TESTER, playerGame, registeredPlayer } from '../../../data-access/testing/fake-admin-players-api';
import { PermissionChange } from '../player-permissions/player-permissions.component';
import { renderHost } from '../../testing/host';
import { PlayerDetailComponent } from './player-detail.component';

@Component({
  imports: [PlayerDetailComponent],
  template: `<app-player-detail [player]="player()" [definitions]="definitions" [lockedKeys]="locked()" [history]="games()" [historyStatus]="'idle'" [contributes]="contributes()" [contribution]="contribution"
    [pseudoErrorKey]="pseudoError()" (permissionToggled)="changes.push($event)" (pseudoResetConfirmed)="resets = resets + 1" />`,
})
class HostComponent {
  readonly definitions = [TESTER, { key: 'players.admin', sensitive: true, grantable: false }];
  readonly player = signal(registeredPlayer({ id: 'a', pseudo: 'Alice', email: 'alice@example.com', gamesPlayed: 7, currentStreak: 4, streakFreezes: 1 }));
  readonly locked = signal<readonly string[]>([]);
  readonly games = signal([playerGame()]);
  readonly pseudoError = signal<string | null>(null);
  readonly contributes = signal(false);
  readonly contribution = contributor();
  readonly changes: PermissionChange[] = [];
  resets = 0;
}

describe('PlayerDetailComponent', () => {
  it('ne montre la section Contributions que pour un compte qui peut proposer', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="player-contributions"]')).toBeNull();

    host.contributes.set(true);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="player-contributions"]')).not.toBeNull();
  });

  it('résume le compte : parties, série et gels, sans jamais l\'email', () => {
    const { element } = renderHost(HostComponent);
    const facts = element.querySelector('[data-testid="player-facts"]')?.textContent ?? '';
    expect(facts).toContain('7');
    expect(facts).toContain('4');
    expect(element.textContent).not.toContain('alice@example.com');
    expect(element.textContent).not.toContain('a•••@example.com');
  });

  it('un admin porte son badge et l\'explication de son droit', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="player-admin-note"]')).toBeNull();
    host.player.set(registeredPlayer({ id: 'a', isAdmin: true }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="player-admin-note"]')?.textContent).toContain('admin.players.adminNote');
  });

  it('un interrupteur de droit émet la clé et le nouvel état', () => {
    const { host, element } = renderHost(HostComponent);
    (element.querySelector('[data-permission="players.tester"]') as HTMLButtonElement).click();
    expect(host.changes).toEqual([{ key: 'players.tester', enabled: true }]);
  });

  it('dit pourquoi le droit du seul admin ne se retire pas', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.player.set(registeredPlayer({ id: 'a', isAdmin: true, permissions: ['players.admin'] }));
    host.locked.set(['players.admin']);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="permission-locked"]')).not.toBeNull();
  });

  it('montre l\'historique et la remise à zéro du pseudo', () => {
    const { host, element, click, fixture } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="player-history"]')?.textContent).toContain('admin.players.status.Completed');
    click('pseudo-reset-open');
    click('confirm-pseudo-reset');
    expect(host.resets).toBe(1);
    host.pseudoError.set('errors.common.not_found');
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="pseudo-reset-error"]')).not.toBeNull();
  });
});

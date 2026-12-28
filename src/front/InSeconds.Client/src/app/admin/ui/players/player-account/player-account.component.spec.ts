import { Component, signal } from '@angular/core';
import { TESTER, registeredPlayer } from '../../../data-access/testing/fake-admin-players-api';
import { renderHost } from '../../testing/host';
import { PermissionChange } from '../player-permissions/player-permissions.component';
import { PlayerAccountComponent } from './player-account.component';

@Component({
  imports: [PlayerAccountComponent],
  template: `<app-player-account [player]="player()" [definitions]="definitions" [lockedKeys]="locked()" [pseudoErrorKey]="pseudoError()"
    (permissionToggled)="changes.push($event)" (pseudoResetConfirmed)="resets = resets + 1" (notificationTested)="tests = tests + 1" />`,
})
class HostComponent {
  readonly definitions = [TESTER, { key: 'players.admin', sensitive: true, grantable: false }];
  readonly player = signal(registeredPlayer({ id: 'a', pseudo: 'Alice', email: 'alice@example.com' }));
  readonly locked = signal<readonly string[]>([]);
  readonly pseudoError = signal<string | null>(null);
  readonly changes: PermissionChange[] = [];
  resets = 0;
  tests = 0;
}

describe('PlayerAccountComponent', () => {
  it('jamais l\'email, même masqué', () => {
    const { element } = renderHost(HostComponent);
    expect(element.textContent).not.toContain('@example.com');
  });

  it('un admin a l\'explication de son droit ; le seul admin voit pourquoi il ne se retire pas', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="player-admin-note"]')).toBeNull();
    host.player.set(registeredPlayer({ id: 'a', isAdmin: true, permissions: ['players.admin'] }));
    host.locked.set(['players.admin']);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="player-admin-note"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="permission-locked"]')).not.toBeNull();
  });

  it('un interrupteur de droit émet la clé et le nouvel état', () => {
    const { host, element } = renderHost(HostComponent);
    (element.querySelector('[data-permission="players.tester"]') as HTMLButtonElement).click();
    expect(host.changes).toEqual([{ key: 'players.tester', enabled: true }]);
  });

  it('les notifications seulement pour qui en reçoit', () => {
    const { host, fixture, element, click } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="player-notifications"]')).toBeNull();
    host.player.set(registeredPlayer({ id: 'a', notifications: { devices: ['Safari · iPhone'] } }));
    fixture.detectChanges();
    click('notification-test');
    expect(host.tests).toBe(1);
  });

  it('la remise à zéro du pseudo se confirme, son refus se dit', () => {
    const { host, fixture, element, click } = renderHost(HostComponent);
    click('pseudo-reset-open');
    click('confirm-pseudo-reset');
    expect(host.resets).toBe(1);
    host.pseudoError.set('errors.common.not_found');
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="pseudo-reset-error"]')).not.toBeNull();
  });
});

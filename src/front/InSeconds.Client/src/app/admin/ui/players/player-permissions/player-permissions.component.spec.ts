import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PermissionDefinition } from '../../../domain/registered-player';
import { PermissionChange, PlayerPermissionsComponent } from './player-permissions.component';

const TESTER: PermissionDefinition = { key: 'players.tester', sensitive: false, grantable: true };
const ADMIN: PermissionDefinition = { key: 'players.admin', sensitive: true, grantable: false };

describe('PlayerPermissionsComponent', () => {
  function render(definitions: readonly PermissionDefinition[], granted: readonly string[], pending: readonly string[] = [], locked: readonly string[] = []) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayerPermissionsComponent);
    fixture.componentRef.setInput('definitions', definitions);
    fixture.componentRef.setInput('grantedKeys', granted);
    fixture.componentRef.setInput('pendingKeys', pending);
    fixture.componentRef.setInput('lockedKeys', locked);
    const changes: PermissionChange[] = [];
    fixture.componentInstance.toggled.subscribe(change => changes.push(change));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { changes, locked: () => element.querySelector('[data-testid="permission-locked"]'), switches: () => Array.from(element.querySelectorAll<HTMLButtonElement>('[data-testid="permission-switch"]')) };
  }

  it('un interrupteur par droit : son état dit si le compte l\'a, un clic demande l\'état inverse', () => {
    const off = render([TESTER], []);
    expect(off.switches()[0].getAttribute('role')).toBe('switch');
    expect(off.switches()[0].getAttribute('aria-checked')).toBe('false');
    off.switches()[0].click();
    expect(off.changes).toEqual([{ key: 'players.tester', enabled: true }]);

    TestBed.resetTestingModule();
    const on = render([TESTER], ['players.tester']);
    expect(on.switches()[0].getAttribute('aria-checked')).toBe('true');
    on.switches()[0].click();
    expect(on.changes).toEqual([{ key: 'players.tester', enabled: false }]);
  });

  it('grise l\'interrupteur dont l\'API n\'a pas répondu, sans rien demander au clic', () => {
    const view = render([TESTER], [], ['players.tester']);

    expect(view.switches()[0].disabled).toBe(true);
    view.switches()[0].click();
    expect(view.changes).toEqual([]);
  });

  it('un droit que l\'écran ne donne pas ne se montre que si le compte l\'a, pour le retirer', () => {
    expect(render([TESTER, ADMIN], []).switches()).toHaveLength(1);

    TestBed.resetTestingModule();
    expect(render([TESTER, ADMIN], ['players.admin']).switches()).toHaveLength(2);
  });

  it('ne montre aucune section sans droit à afficher', () => {
    expect(render([ADMIN], []).switches()).toHaveLength(0);
  });

  it('un droit verrouillé est désactivé et dit pourquoi', () => {
    const view = render([ADMIN], ['players.admin'], [], ['players.admin']);

    expect(view.switches()[0].disabled).toBe(true);
    expect(view.locked()).not.toBeNull();
    view.switches()[0].click();
    expect(view.changes).toEqual([]);
  });
});

import { Component, signal } from '@angular/core';
import { adminGroup } from '../../../data-access/testing/fake-admin-groups-api';
import { renderHost } from '../../testing/host';
import { GroupRowComponent } from './group-row.component';

@Component({
  imports: [GroupRowComponent],
  template: `<ul><li appGroupRow [group]="group()" (opened)="opens = opens + 1"></li></ul>`,
})
class HostComponent {
  group = signal(adminGroup({ id: 4, name: 'Les copains', memberCount: 3, ownerPseudo: 'Alice' }));
  opens = 0;
}

describe('GroupRowComponent', () => {
  it('montre le nom, le nombre de membres et le créateur', () => {
    const { element } = renderHost(HostComponent);
    const row = element.querySelector('[data-testid="admin-group"]')!;
    expect(row.querySelector('[data-testid="admin-group-name"]')?.textContent).toBe('Les copains');
    expect(row.textContent).toContain('Alice');
    expect(row.querySelector('[data-testid="admin-group-members"]')?.textContent).toBe('3');
  });

  it('un trait quand le créateur est introuvable', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.group.set(adminGroup({ id: 4, ownerPseudo: null, memberCount: 3 }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="admin-group"]')?.textContent).not.toContain('Alice');
    expect(element.querySelector('[data-testid="admin-group"]')?.textContent).toContain('-');
  });

  it('n\'a aucune modération : elle est sur la page du groupe', () => {
    const { element } = renderHost(HostComponent);
    for (const id of ['rename-group', 'reset-group-name', 'delete-group', 'group-panel']) expect(element.querySelector(`[data-testid="${id}"]`)).toBeNull();
  });

  it('le nom comme la ligne entière ouvrent la page du groupe, une fois par clic', () => {
    const { element, host, click } = renderHost(HostComponent);
    click('open-group');
    expect(host.opens).toBe(1);
    (element.querySelector('[data-testid="admin-group"]') as HTMLElement).click();
    expect(host.opens).toBe(2);
  });
});

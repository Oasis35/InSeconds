import { Component, signal } from '@angular/core';
import { adminGroup } from '../../../data-access/testing/fake-admin-groups-api';
import { renderHost } from '../../testing/host';
import { GroupRowComponent } from './group-row.component';

@Component({
  imports: [GroupRowComponent],
  template: `<ul><li appGroupRow [group]="group()" [open]="open()" (opened)="opens = opens + 1"></li></ul>`,
})
class HostComponent {
  group = signal(adminGroup({ id: 4, name: 'Les copains', memberCount: 3, ownerPseudo: 'Alice', createdAt: '2026-11-01T10:00:00Z' }));
  open = signal(false);
  opens = 0;
}

describe('GroupRowComponent', () => {
  it('montre le nom, le nombre de membres, le créateur et la création', () => {
    const { element } = renderHost(HostComponent);
    const row = element.querySelector('[data-testid="admin-group"]')!;
    expect(row.querySelector('[data-testid="admin-group-name"]')?.textContent).toBe('Les copains');
    expect(row.textContent).toContain('Alice');
    expect(row.textContent).toContain('01/11/2026');
    expect(row.querySelector('[data-testid="admin-group-members"]')?.textContent).toBe('3');
  });

  it('un trait quand le créateur est introuvable', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.group.set(adminGroup({ id: 4, ownerPseudo: null, memberCount: 3 }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="admin-group"]')?.textContent).not.toContain('Alice');
    expect(element.querySelector('[data-testid="admin-group"]')?.textContent).toContain('-');
  });

  it('n\'a aucune modération : elle est dans la feuille', () => {
    const { element } = renderHost(HostComponent);
    for (const id of ['rename-group', 'reset-group-name', 'delete-group', 'group-panel']) expect(element.querySelector(`[data-testid="${id}"]`)).toBeNull();
  });

  it('le nom comme la ligne entière ouvrent la feuille, une fois par clic', () => {
    const { element, host, click } = renderHost(HostComponent);
    click('open-group');
    expect(host.opens).toBe(1);
    (element.querySelector('[data-testid="admin-group"]') as HTMLElement).click();
    expect(host.opens).toBe(2);
  });

  it('la ligne dont la feuille est ouverte a un fond, le bouton le dit', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    const row = element.querySelector('[data-testid="admin-group"]') as HTMLElement;
    const button = element.querySelector('[data-testid="open-group"]')!;
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(row.style.background).toBe('');

    host.open.set(true);
    fixture.detectChanges();

    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(row.style.background).toContain('var(--bg-inactive)');
  });
});

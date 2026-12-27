import { Component, signal } from '@angular/core';
import { adminGroup } from '../../../data-access/testing/fake-admin-groups-api';
import { AdminGroup } from '../../../domain/admin-group';
import { finishPending, renderHost } from '../../testing/host';
import { GroupModerationComponent } from './group-moderation.component';

@Component({
  imports: [GroupModerationComponent],
  template: `<app-group-moderation [group]="group()" [pending]="pending()" [errorKey]="errorKey()"
    (renamed)="renamed.push($event)"
    (resetNameRequested)="resets = resets + 1" (removeRequested)="removals = removals + 1" />`,
})
class HostComponent {
  group = signal<AdminGroup>(adminGroup({ id: 4, name: 'Les copains', memberCount: 3, ownerPseudo: 'Alice' }));
  pending = signal(false);
  errorKey = signal<string | null>(null);
  renamed: string[] = [];
  resets = 0;
  removals = 0;
}

describe('GroupModerationComponent', () => {
  it('passer à un autre groupe annule une confirmation en cours : la suppression n\'est plus armée', () => {
    const { element, host, fixture, click } = renderHost(HostComponent);
    click('delete-group');
    expect(element.querySelector('[data-testid="confirm-delete"]')).not.toBeNull();

    host.group.set(adminGroup({ id: 5, name: 'Les voisins' }));
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="confirm-delete"]')).toBeNull();
    expect(element.querySelector('[data-testid="delete-group"]')).not.toBeNull();
    expect(host.removals).toBe(0);
  });

  it('un renommage du même groupe ne referme pas la confirmation en cours', () => {
    const { element, host, fixture, click } = renderHost(HostComponent);
    click('delete-group');
    host.group.set(adminGroup({ id: 4, name: 'Un autre nom' }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="confirm-delete"]')).not.toBeNull();
  });

  it('renomme sur place avec le nom rogné', () => {
    const { fixture, element, host, click } = renderHost(HostComponent);
    click('rename-group');
    const input = element.querySelector('input') as HTMLInputElement;
    expect(input.value).toBe('Les copains');
    input.value = '  Les amis ';
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(host.renamed).toEqual(['Les amis']);
  });

  it('ne renomme pas avec un nom vide', () => {
    const { fixture, element, host, click } = renderHost(HostComponent);
    click('rename-group');
    const input = element.querySelector('input') as HTMLInputElement;
    input.value = '   ';
    input.dispatchEvent(new Event('input'));
    element.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(host.renamed).toEqual([]);
  });

  it('demande confirmation avant de remettre le nom à zéro', () => {
    const { host, click } = renderHost(HostComponent);
    click('reset-group-name');
    expect(host.resets).toBe(0);
    click('confirm-reset');
    expect(host.resets).toBe(1);
  });

  it('demande confirmation avant de supprimer, et peut renoncer', () => {
    const { element, host, fixture, click } = renderHost(HostComponent);
    click('delete-group');
    expect(host.removals).toBe(0);
    expect(element.querySelector('[data-testid="confirm-delete"]')).not.toBeNull();
    (Array.from(element.querySelectorAll('[data-testid="group-moderation"] button')).find(b => b.textContent?.includes('admin.groups.cancel')) as HTMLElement).click();
    fixture.detectChanges();
    expect(host.removals).toBe(0);
    expect(element.querySelector('[data-testid="confirm-delete"]')).toBeNull();
  });

  it('se referme quand l\'attente se termine sans refus, et reste ouverte avec un refus', () => {
    const { fixture, element, host, click } = renderHost(HostComponent);
    click('delete-group');
    finishPending(fixture, host, 'errors.social.group_not_found');
    expect(element.querySelector('[data-testid="group-error"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="confirm-delete"]')).not.toBeNull();

    finishPending(fixture, host, null);
    expect(element.querySelector('[data-testid="confirm-delete"]')).toBeNull();
  });
});

import { Component, signal } from '@angular/core';
import { AdminPlaylistOwner } from '../../../domain/admin-playlist';
import { renderHost } from '../../testing/host';
import { OwnerListComponent } from './owner-list.component';

@Component({
  imports: [OwnerListComponent],
  template: `<app-admin-owner-list [owners]="owners" [selected]="selected()" (chosen)="chosen.push($event)" />`,
})
class HostComponent {
  owners: AdminPlaylistOwner[] = [{ pseudo: 'Paul', playlists: 10, problems: 5 }, { pseudo: 'Léa', playlists: 3, problems: 0 }];
  selected = signal<string | null>(null);
  chosen: (string | null)[] = [];
}

describe('OwnerListComponent', () => {
  it('liste les déposants avec leurs compteurs', () => {
    const { element } = renderHost(HostComponent);
    const choices = element.querySelectorAll('[data-testid="owner-choice"]');
    expect(choices).toHaveLength(2);
    expect(choices[0].textContent).toContain('Paul');
  });

  it('choisir un pseudo l\'émet, le choisir à nouveau le relâche', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    (element.querySelectorAll('[data-testid="owner-choice"]')[0] as HTMLElement).click();
    host.selected.set('Paul');
    fixture.detectChanges();
    (element.querySelectorAll('[data-testid="owner-choice"]')[0] as HTMLElement).click();
    expect(host.chosen).toEqual(['Paul', null]);
  });

  it('« Avec problèmes » ne garde que ceux qui en ont', () => {
    const { element, click } = renderHost(HostComponent);
    click('owner-only-problems');
    const choices = element.querySelectorAll('[data-testid="owner-choice"]');
    expect(choices).toHaveLength(1);
    expect(choices[0].textContent).toContain('Paul');
  });

  it('la recherche ignore les accents', () => {
    const { element, fixture } = renderHost(HostComponent);
    const input = element.querySelector('input')!;
    input.value = 'lea';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(element.querySelectorAll('[data-testid="owner-choice"]')).toHaveLength(1);
  });
});

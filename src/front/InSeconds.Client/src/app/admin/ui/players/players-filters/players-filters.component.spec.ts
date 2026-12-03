import { Component, signal } from '@angular/core';
import { PlayerCountFilter, PlayerSort } from '../../../domain/registered-player';
import { renderHost } from '../../testing/host';
import { PlayersFiltersComponent } from './players-filters.component';

@Component({
  imports: [PlayersFiltersComponent],
  template: `<app-players-filters [totalCount]="12" [recentCount]="recent()" [testerCount]="testers()" [contributorCount]="contributors()" [active]="active()" [sort]="sort()"
    (toggled)="toggled.push($event)" (cleared)="cleared = cleared + 1" (sortToggled)="sorts = sorts + 1" />`,
})
class HostComponent {
  readonly recent = signal(3);
  readonly testers = signal(2);
  readonly contributors = signal(1);
  readonly active = signal<PlayerCountFilter | null>(null);
  readonly sort = signal<PlayerSort>('lastSeen');
  readonly toggled: string[] = [];
  cleared = 0;
  sorts = 0;
}

describe('PlayersFiltersComponent', () => {
  const chip = (element: HTMLElement, id: string) => element.querySelector(`[data-testid="${id}"]`) as HTMLButtonElement | null;

  it('« Tous » est allumé quand aucun filtre n\'est posé', () => {
    const { element } = renderHost(HostComponent);
    expect(chip(element, 'count-filter-all')?.getAttribute('aria-pressed')).toBe('true');
    expect(chip(element, 'count-filter-recent')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('un clic sur Récents ou Testeurs émet le filtre, « Tous » les défait', () => {
    const { host, click } = renderHost(HostComponent);
    click('count-filter-recent');
    click('count-filter-testers');
    click('count-filter-contributors');
    click('count-filter-all');
    expect(host.toggled).toEqual(['recent', 'testers', 'contributors']);
    expect(host.cleared).toBe(1);
  });

  it('un compteur à zéro disparaît, sauf s\'il est le filtre en cours', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.recent.set(0);
    host.testers.set(0);
    host.contributors.set(0);
    fixture.detectChanges();
    expect(chip(element, 'count-filter-recent')).toBeNull();
    expect(chip(element, 'count-filter-testers')).toBeNull();
    expect(chip(element, 'count-filter-contributors')).toBeNull();

    host.active.set('testers');
    fixture.detectChanges();
    expect(chip(element, 'count-filter-testers')?.getAttribute('aria-pressed')).toBe('true');
    expect(chip(element, 'count-filter-all')?.getAttribute('aria-pressed')).toBe('false');
  });

  it('le tri « inscrits » s\'allume quand il est choisi et émet au clic', () => {
    const { host, fixture, element, click } = renderHost(HostComponent);
    expect(chip(element, 'sort-created')?.getAttribute('aria-pressed')).toBe('false');
    click('sort-created');
    expect(host.sorts).toBe(1);
    host.sort.set('created');
    fixture.detectChanges();
    expect(chip(element, 'sort-created')?.getAttribute('aria-pressed')).toBe('true');
  });
});

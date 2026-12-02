import { Component, signal } from '@angular/core';
import { SearchPick, SearchResults } from '../../../domain/admin-search';
import { renderHost } from '../../testing/host';
import { SearchResultsComponent } from './search-results.component';

@Component({
  imports: [SearchResultsComponent],
  template: `<app-search-results [results]="results()" (picked)="picks.push($event)" />`,
})
class Host {
  readonly results = signal<SearchResults>({
    players: [{ id: 'p1', pseudo: 'Bob' }],
    groups: [{ id: 1, name: 'Les copains', memberCount: 3 }],
    tracks: [{ id: 10, artist: 'Abba', title: 'Waterloo' }],
    total: 3, hidden: 0,
  });
  readonly picks: SearchPick[] = [];
}

describe('SearchResultsComponent', () => {
  it('groupe les résultats par type et émet le choix', () => {
    const { element, host, click } = renderHost(Host);
    expect(element.querySelector('[data-testid="search-players"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="search-groups"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="search-tracks"]')).not.toBeNull();

    click('search-hit-group');
    click('search-hit-track');
    click('search-hit-player');

    expect(host.picks.map(p => p.kind)).toEqual(['group', 'track', 'player']);
  });

  it('ne montre pas les types sans résultat et dit les résultats en trop', () => {
    const { element, host, fixture } = renderHost(Host);

    host.results.set({ players: [], groups: [], tracks: [{ id: 1, artist: 'A', title: 'B' }], total: 1, hidden: 4 });
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="search-players"]')).toBeNull();
    expect(element.querySelector('[data-testid="search-hidden"]')).not.toBeNull();
  });
});

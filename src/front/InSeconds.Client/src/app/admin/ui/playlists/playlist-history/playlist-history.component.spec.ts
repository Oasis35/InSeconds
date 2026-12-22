import { Component, signal } from '@angular/core';
import { AdminRefreshRun, AdminRefreshRunDetail } from '../../../domain/admin-playlist';
import { adminRefreshRun } from '../../../data-access/testing/fake-admin-playlists-api';
import { renderHost } from '../../testing/host';
import { PlaylistHistoryComponent, beforeAfter } from './playlist-history.component';

@Component({
  imports: [PlaylistHistoryComponent],
  template: `<app-playlist-history [runs]="runs()" [errorKey]="errorKey()" [openRunId]="openRunId()" [runDetail]="runDetail()" (chosen)="chosen.push($event)" (retry)="retries = retries + 1" />`,
})
class HostComponent {
  runs = signal<AdminRefreshRun[] | null>(null);
  errorKey = signal<string | null>(null);
  openRunId = signal<number | null>(null);
  runDetail = signal<AdminRefreshRunDetail | null>(null);
  chosen: (number | null)[] = [];
  retries = 0;
}

describe('PlaylistHistoryComponent', () => {
  it('beforeAfter : « 38 → 36 », la valeur seule si elle ne bouge pas, un trait si inconnue', () => {
    expect(beforeAfter(38, 36)).toBe('38 → 36');
    expect(beforeAfter(5, 5)).toBe('5');
    expect(beforeAfter(null, null)).toBe('-');
    expect(beforeAfter(null, 4)).toBe('? → 4');
  });

  it('chargement, puis journal vide', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="history-loading"]')).not.toBeNull();
    host.runs.set([]);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="history-empty"]')).not.toBeNull();
  });

  it('un échec se montre et se réessaie', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.errorKey.set('errors.generic');
    fixture.detectChanges();
    (element.querySelector('button') as HTMLElement).click();
    expect(host.retries).toBe(1);
  });

  it('une ligne par vérification, la ligne choisie se déplie et se replie', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.runs.set([adminRefreshRun({ id: 2, changedTracks: 1, scope: 'pool' }), adminRefreshRun({ id: 1 })]);
    fixture.detectChanges();
    const runs = element.querySelectorAll('[data-testid="history-run"]');
    expect(runs).toHaveLength(2);
    expect(element.querySelector('[data-testid="history-summary"]')?.textContent?.replace(/\s+/g, ' ')).toContain('38 → 39');

    (runs[0] as HTMLElement).click();
    host.openRunId.set(2);
    host.runDetail.set({ run: adminRefreshRun({ id: 2 }), changes: [{ artist: 'A', title: 'T', kind: 'turned_silent' }] });
    fixture.detectChanges();
    expect(host.chosen).toEqual([2]);
    expect(element.querySelectorAll('[data-testid="history-change"]')).toHaveLength(1);

    (element.querySelectorAll('[data-testid="history-run"]')[0] as HTMLElement).click();
    expect(host.chosen).toEqual([2, null]);
  });
});

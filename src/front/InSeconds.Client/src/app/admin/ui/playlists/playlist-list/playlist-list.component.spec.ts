import { Component, signal } from '@angular/core';
import { adminPlaylistDetail } from '../../../data-access/testing/fake-admin-playlists-api';
import { AdminRefreshRun, PlaylistList } from '../../../domain/admin-playlist';
import { renderHost } from '../../testing/host';
import { PlaylistListComponent } from './playlist-list.component';

@Component({
  imports: [PlaylistListComponent],
  template: `<app-playlist-list [detail]="detail()" [list]="list()" [wide]="true" [history]="history()" (historyRequested)="historyLoads = historyLoads + 1" (exportRequested)="exports.push($event)" />`,
})
class HostComponent {
  detail = signal(adminPlaylistDetail({
    silent: [{ artist: 'Kavinsky', title: 'Nightcall' }],
    tracks: [
      { position: 1, artist: 'A', title: 'Muet', state: 'silent', substitution: null, silentNotedAt: '2026-12-10T10:00:00Z' },
      { position: 2, artist: 'B', title: 'Ok', state: 'replaced', substitution: 'same_isrc', silentNotedAt: null },
    ],
    pool: [{ artist: 'C', title: 'T', state: 'playable', addedAt: '2026-12-01T10:00:00Z', checkedAt: null, replacementArtist: null, replacementTitle: null, replacementKind: null }],
  }));
  list = signal<PlaylistList>('silent');
  history = signal<readonly AdminRefreshRun[] | null>(null);
  historyLoads = 0;
  exports: string[] = [];
}

describe('PlaylistListComponent', () => {
  it('ne montre que la liste demandée', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    const shown = () => ['detail-silent', 'detail-tracks', 'detail-pool', 'admin-playlist-history'].filter(id => element.querySelector(`[data-testid="${id}"]`));
    expect(shown()).toEqual(['detail-silent']);
    for (const [list, id] of [['tracks', 'detail-tracks'], ['pool', 'detail-pool'], ['history', 'admin-playlist-history']] as const) {
      host.list.set(list);
      fixture.detectChanges();
      expect(shown()).toEqual([id]);
    }
  });

  it('les morceaux du dernier tirage, avec leur état et la version qui les remplace', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.list.set('tracks');
    fixture.detectChanges();
    const rows = element.querySelectorAll('[data-testid="detail-tracks"] li');
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('admin.playlists.trackState.silent');
    expect(rows[1].textContent).toContain('admin.playlists.substitution.same_isrc');
  });

  it('l\'historique se demande à l\'ouverture, une seule fois', () => {
    const { host, fixture } = renderHost(HostComponent);
    expect(host.historyLoads).toBe(0);
    host.list.set('history');
    fixture.detectChanges();
    expect(host.historyLoads).toBe(1);
    host.history.set([]);
    host.list.set('tracks');
    fixture.detectChanges();
    host.list.set('history');
    fixture.detectChanges();
    expect(host.historyLoads).toBe(1);
  });

  it('l\'export des muets est demandé à la page', () => {
    const { host, click } = renderHost(HostComponent);
    click('muted-export');
    expect(host.exports).toEqual(['muted']);
  });
});

import { Component, signal } from '@angular/core';
import { AdminPlaylistDetail } from '../../../domain/admin-playlist';
import { adminPlaylist, adminPlaylistDetail } from '../../../data-access/testing/fake-admin-playlists-api';
import { renderHost } from '../../testing/host';
import { PlaylistDetailComponent } from './playlist-detail.component';

@Component({
  imports: [PlaylistDetailComponent],
  template: `<app-playlist-detail [detail]="detail()" [errorKey]="errorKey()" [refreshing]="refreshing()" [refreshErrorKey]="refreshError()" [refreshQueued]="queued()" (refresh)="refreshes = refreshes + 1" (historyRequested)="historyLoads = historyLoads + 1" (retry)="retries = retries + 1" />`,
})
class HostComponent {
  detail = signal<AdminPlaylistDetail | null>(null);
  errorKey = signal<string | null>(null);
  retries = 0;
  historyLoads = 0;
  refreshes = 0;
  refreshing = signal(false);
  refreshError = signal<string | null>(null);
  queued = signal(false);
}

describe('PlaylistDetailComponent', () => {
  it('chargement : un message, rien d\'autre', () => {
    const { element } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="detail-loading"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="detail-tracks"]')).toBeNull();
  });

  it('un échec se montre et se réessaie', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.errorKey.set('errors.generic');
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="detail-loading"]')).toBeNull();
    (element.querySelector('button') as HTMLElement).click();
    expect(host.retries).toBe(1);
  });

  it('montre le déposant, les dates, les compteurs et les morceaux avec leur état', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.detail.set(adminPlaylistDetail({
      playlist: adminPlaylist({ creatorPseudo: 'Alice', silent: 1, sentSilent: 2 }),
      tracks: [
        { position: 1, artist: 'A', title: 'Muet', state: 'silent', substitution: null, silentNotedAt: '2026-12-10T10:00:00Z' },
        { position: 2, artist: 'B', title: 'Ok', state: 'replaced', substitution: 'same_isrc', silentNotedAt: null },
      ],
    }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="detail-owner"]')?.textContent).toContain('Alice');
    expect(element.querySelector('[data-testid="detail-checked"]')?.textContent).toContain('20/12/2026 09:00');
    expect(element.querySelector('[data-testid="detail-next"]')?.textContent).toContain('21/12/2026 09:00');
    expect(element.querySelector('[data-testid="detail-alert"]')).not.toBeNull();
    expect(element.querySelectorAll('[data-testid="detail-tracks"] li')).toHaveLength(2);
    expect(element.querySelector('[data-testid="detail-pool"]')).toBeNull();
  });

  it('montre le pool et la version jouable d\'un muet', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.detail.set(adminPlaylistDetail({
      pool: [{ artist: 'A', title: 'T', state: 'replaced', addedAt: '2026-12-01T10:00:00Z', checkedAt: null, replacementArtist: 'A2', replacementTitle: 'T2', replacementKind: 'close_version' }],
    }));
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="pool-replacement"]')?.textContent).toContain('A2 · T2');
  });

  it('liste tous les muets sans solution d\'une playlist Deezer et donne le lien d\'origine', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.detail.set(adminPlaylistDetail({ silent: [{ artist: 'Kavinsky', title: 'Nightcall' }, { artist: 'B', title: 'U' }], originUrl: 'https://www.deezer.com/playlist/1' }));
    fixture.detectChanges();
    expect(element.querySelectorAll('[data-testid="detail-silent"] li')).toHaveLength(2);
    const link = element.querySelector<HTMLAnchorElement>('[data-testid="detail-origin"]')!;
    expect(link.href).toBe('https://www.deezer.com/playlist/1');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('sans liste de muets ni lien (playlist faite à la main), rien n\'est montré', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    host.detail.set(adminPlaylistDetail());
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="detail-silent"]')).toBeNull();
    expect(element.querySelector('[data-testid="detail-origin"]')).toBeNull();
  });

  it('le filtre du pool ne garde que les muets sans solution', () => {
    const { element, host, fixture } = renderHost(HostComponent);
    const base = { addedAt: '2026-12-01T10:00:00Z', checkedAt: null, replacementArtist: null, replacementTitle: null, replacementKind: null };
    host.detail.set(adminPlaylistDetail({ pool: [{ artist: 'A', title: 'ok', state: 'playable', ...base }, { artist: 'B', title: 'muet', state: 'silent', ...base }] }));
    fixture.detectChanges();
    expect(element.querySelectorAll('[data-testid="detail-pool"] li')).toHaveLength(2);
    element.querySelector<HTMLButtonElement>('[data-testid="detail-pool-silent-only"]')!.click();
    fixture.detectChanges();
    expect(element.querySelectorAll('[data-testid="detail-pool"] li')).toHaveLength(1);
  });

  it('« Actualiser » émet la relance, se grise pendant qu\'elle court, et montre son refus', () => {
    const { element, host, fixture, click } = renderHost(HostComponent);
    host.detail.set(adminPlaylistDetail());
    fixture.detectChanges();
    click('detail-refresh');
    expect(host.refreshes).toBe(1);
    host.refreshing.set(true);
    host.refreshError.set('errors.playlists.refresh_too_soon');
    host.queued.set(true);
    fixture.detectChanges();
    expect((element.querySelector('[data-testid="detail-refresh"]') as HTMLButtonElement).disabled).toBe(true);
    expect(element.querySelector('[data-testid="detail-refresh-error"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="detail-refresh-queued"]')).not.toBeNull();
  });

  it('l\'onglet Historique demande le journal une fois, et montre son contenu', () => {
    const { element, host, fixture, click } = renderHost(HostComponent);
    host.detail.set(adminPlaylistDetail());
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="detail-tracks"]')).not.toBeNull();

    click('detail-tab-history');
    expect(host.historyLoads).toBe(1);
    expect(element.querySelector('[data-testid="detail-tracks"]')).toBeNull();
    expect(element.querySelector('[data-testid="admin-playlist-history"]')).not.toBeNull();

    click('detail-tab-tracks');
    expect(element.querySelector('[data-testid="detail-tracks"]')).not.toBeNull();
  });
});

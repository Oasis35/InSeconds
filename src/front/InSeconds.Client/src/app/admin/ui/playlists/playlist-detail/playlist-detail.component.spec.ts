import { Component, signal } from '@angular/core';
import { AdminPlaylistDetail } from '../../../domain/admin-playlist';
import { adminPlaylist, adminPlaylistDetail } from '../../../data-access/testing/fake-admin-playlists-api';
import { renderHost } from '../../testing/host';
import { PlaylistDetailComponent } from './playlist-detail.component';

@Component({
  imports: [PlaylistDetailComponent],
  template: `<app-playlist-detail [detail]="detail()" [wide]="wide()" [errorKey]="errorKey()" [refreshing]="refreshing()" [refreshErrorKey]="refreshError()" [refreshQueued]="queued()" (refresh)="refreshes = refreshes + 1" (historyRequested)="historyLoads = historyLoads + 1" (retry)="retries = retries + 1" (exportRequested)="exports = exports + 1" />`,
})
class HostComponent {
  detail = signal<AdminPlaylistDetail | null>(null);
  wide = signal(true);
  errorKey = signal<string | null>(null);
  retries = 0;
  historyLoads = 0;
  refreshes = 0;
  exports = 0;
  refreshing = signal(false);
  refreshError = signal<string | null>(null);
  queued = signal(false);
}

describe('PlaylistDetailComponent', () => {
  const silent = [{ artist: 'Kavinsky', title: 'Nightcall' }, { artist: 'B', title: 'U' }];
  const poolBase = { addedAt: '2026-12-01T10:00:00Z', checkedAt: null, replacementArtist: null, replacementTitle: null, replacementKind: null };

  function render(detail: AdminPlaylistDetail = adminPlaylistDetail(), wide = true) {
    const rendered = renderHost(HostComponent);
    rendered.host.wide.set(wide);
    rendered.host.detail.set(detail);
    rendered.fixture.detectChanges();
    const find = (testId: string) => rendered.element.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const click = (testId: string) => {
      find(testId)!.click();
      rendered.fixture.detectChanges();
    };
    return { ...rendered, find, click };
  }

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

  it('montre le déposant, les dates, les compteurs et les morceaux du dernier tirage avec leur état', () => {
    const { element, find, click } = render(adminPlaylistDetail({
      playlist: adminPlaylist({ creatorPseudo: 'Alice', silent: 1, sentSilent: 2 }),
      tracks: [
        { position: 1, artist: 'A', title: 'Muet', state: 'silent', substitution: null, silentNotedAt: '2026-12-10T10:00:00Z' },
        { position: 2, artist: 'B', title: 'Ok', state: 'replaced', substitution: 'same_isrc', silentNotedAt: null },
      ],
    }));
    expect(find('detail-owner')?.textContent).toContain('Alice');
    expect(find('detail-checked')?.textContent).toContain('20/12/2026 09:00');
    expect(find('detail-next')?.textContent).toContain('21/12/2026 09:00');
    expect(find('detail-alert')).not.toBeNull();
    click('detail-tab-tracks');
    expect(element.querySelectorAll('[data-testid="detail-tracks"] li')).toHaveLength(2);
    expect(find('detail-tab-pool')).toBeNull();
  });

  it('PC : les muets sont ouverts d\'office, leur nombre dans l\'onglet, et le lien d\'origine s\'ouvre à part', () => {
    const { element, find } = render(adminPlaylistDetail({ silent, originUrl: 'https://www.deezer.com/playlist/1' }));
    expect(find('detail-tab-silent')?.getAttribute('aria-selected')).toBe('true');
    expect(find('detail-tab-silent')?.textContent).toContain('2');
    expect(element.querySelectorAll('[data-testid="detail-silent"] li')).toHaveLength(2);
    expect(find('detail-menu')).toBeNull();
    const link = find('detail-origin') as HTMLAnchorElement;
    expect(link.href).toBe('https://www.deezer.com/playlist/1');
    expect(link.target).toBe('_blank');
    expect(link.rel).toContain('noopener');
  });

  it('liste des muets illisible : l\'onglet sans nombre et un message ; pas de lien d\'origine', () => {
    const { find } = render();
    expect(find('detail-tab-silent')?.textContent).not.toContain('·');
    expect(find('muted-unavailable')).not.toBeNull();
    expect(find('detail-origin')).toBeNull();
  });

  it('« Exporter en CSV » est demandé à la page, sur PC comme sur téléphone', () => {
    const { click, host, fixture } = render(adminPlaylistDetail({ silent }));
    click('muted-export');
    host.wide.set(false);
    fixture.detectChanges();
    click('detail-export');
    expect(host.exports).toBe(2);
  });

  it('montre le pool et la version jouable d\'un muet, filtrable sur les muets sans solution', () => {
    const { element, find, click } = render(adminPlaylistDetail({
      pool: [
        { artist: 'A', title: 'T', state: 'replaced', ...poolBase, replacementArtist: 'A2', replacementTitle: 'T2', replacementKind: 'close_version' },
        { artist: 'B', title: 'muet', state: 'silent', ...poolBase },
      ],
    }));
    click('detail-tab-pool');
    expect(find('pool-replacement')?.textContent).toContain('A2 · T2');
    expect(element.querySelectorAll('[data-testid="detail-pool"] li')).toHaveLength(2);
    click('detail-pool-silent-only');
    expect(element.querySelectorAll('[data-testid="detail-pool"] li')).toHaveLength(1);
  });

  it('téléphone : une fiche courte avec des lignes, chacune ouvre son écran, Retour revient à la fiche', async () => {
    const { element, find, click, fixture } = render(adminPlaylistDetail({ silent }), false);
    expect(find('detail-row-silent')?.textContent).toContain('2');
    expect(find('detail-row-pool')).toBeNull();
    expect(find('detail-silent')).toBeNull();
    expect(find('detail-tab-silent')).toBeNull();

    click('detail-row-silent');
    await fixture.whenStable();
    expect(element.querySelectorAll('[data-testid="detail-silent"] li')).toHaveLength(2);
    expect(find('detail-screen-title')?.textContent).toContain('2');
    expect(find('detail-counters')).toBeNull();
    expect(document.activeElement).toBe(find('detail-back'));

    click('detail-back');
    await fixture.whenStable();
    expect(find('detail-counters')).not.toBeNull();
    expect(document.activeElement).toBe(find('detail-row-silent'));
  });

  it('téléphone : sans muet, pas de bouton d\'export sur la fiche', () => {
    const { find } = render(adminPlaylistDetail({ silent: [] }), false);
    expect(find('detail-export')).toBeNull();
  });

  it('une autre playlist revient à l\'ouverture de la fiche', () => {
    const { find, click, host, fixture } = render(adminPlaylistDetail({ silent }), false);
    click('detail-row-tracks');

    host.detail.set(adminPlaylistDetail({ playlist: adminPlaylist({ id: 2 }), silent }));
    fixture.detectChanges();

    expect(find('detail-menu')).not.toBeNull();
    expect(find('detail-tracks')).toBeNull();
  });

  it('« Actualiser » émet la relance, se grise pendant qu\'elle court, et montre son refus', () => {
    const { element, host, fixture, click } = render();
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

  it('l\'onglet Historique demande le journal, et montre son contenu', () => {
    const { find, click, host } = render();

    click('detail-tab-history');
    expect(host.historyLoads).toBe(1);
    expect(find('detail-silent')).toBeNull();
    expect(find('admin-playlist-history')).not.toBeNull();

    click('detail-tab-tracks');
    expect(find('detail-tracks')).not.toBeNull();
    expect(find('admin-playlist-history')).toBeNull();
  });
});

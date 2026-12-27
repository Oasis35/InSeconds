import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdminPlaylistDetail, AdminRefreshRun } from '../../../domain/admin-playlist';
import { adminPlaylist, adminPlaylistDetail } from '../../../data-access/testing/fake-admin-playlists-api';
import { renderHost } from '../../testing/host';
import { PlaylistDetailComponent } from './playlist-detail.component';

@Component({
  imports: [PlaylistDetailComponent],
  template: `<app-playlist-detail [detail]="detail()" [wide]="wide()" [list]="list()" (listChosen)="list.set($event)" [history]="history()" (reloadRequested)="reloads = reloads + 1" (replacementsRequested)="replacementRequests.push($event)" (pollRequested)="polls = polls + 1" [errorKey]="errorKey()" [refreshing]="refreshing()" [refreshErrorKey]="refreshError()" [refreshQueued]="queued()" (refresh)="refreshes = refreshes + 1" (historyRequested)="historyLoads = historyLoads + 1" [masking]="masking()" [maskErrorKey]="maskError()" (maskRequested)="masks.push($event)" (retry)="retries = retries + 1" (exportRequested)="exports = exports + 1" />`,
})
class HostComponent {
  detail = signal<AdminPlaylistDetail | null>(null);
  wide = signal(true);
  /** La liste ouverte : tenue par l'adresse dans la page, ici par l'hôte. */
  list = signal<string | null>(null);
  history = signal<readonly AdminRefreshRun[] | null>(null);
  reloads = 0;
  replacementRequests: number[] = [];
  polls = 0;
  errorKey = signal<string | null>(null);
  retries = 0;
  historyLoads = 0;
  refreshes = 0;
  exports = 0;
  refreshing = signal(false);
  refreshError = signal<string | null>(null);
  queued = signal(false);
  masking = signal(false);
  maskError = signal<string | null>(null);
  masks: boolean[] = [];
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

  it('les remplacés sont ceux de toute la playlist, et chaque titre annoncé a sa raison', () => {
    const { element, find } = render(adminPlaylistDetail({
      playlist: adminPlaylist({ announced: 444, playable: 416, silent: 0, replaced: 0 }), composition: { replaced: 102, duplicates: 27, missing: 1, overLimit: 0 },
    }));
    expect([...element.querySelectorAll('[data-testid="detail-counters"] b')].map(b => b.textContent)).toEqual(['444', '416', '0', '1']);
    expect(find('detail-replaced')?.textContent?.trim()).toBe('admin.playlists.detail.replacedNote.other');
    expect([...find('detail-gap')!.querySelectorAll('li')].map(li => li.textContent!.trim())).toEqual(['admin.playlists.detail.gap.duplicates.other']);
  });

  it('« Voir ses N remplacements » ouvre la revue de cette playlist ; rien sans remplacé ni sans la liste', () => {
    const { host, find, click } = render(adminPlaylistDetail({
      playlist: adminPlaylist({ id: 7, announced: 444, playable: 416, silent: 0 }), composition: { replaced: 102, duplicates: 0, missing: 0, overLimit: 0 },
    }));
    expect(find('detail-replacements')?.textContent?.trim()).toBe('admin.playlists.detail.viewReplacements.other');

    click('detail-replacements');
    expect(host.replacementRequests).toEqual([7]);

  });

  it('aucun remplacé, ou liste pas en mémoire : pas de bouton « Voir ses remplacements »', () => {
    const none = render(adminPlaylistDetail({ composition: { replaced: 0, duplicates: 0, missing: 0, overLimit: 0 } }));
    expect(none.find('detail-replacements')).toBeNull();
    TestBed.resetTestingModule();

    const unknown = render(adminPlaylistDetail({ composition: null }));
    expect(unknown.find('detail-replacements')).toBeNull();
  });

  it('compte juste, ou liste pas en mémoire : aucune ligne d\'écart, et des remplacés inconnus sans la liste', () => {
    const { element, find } = render(adminPlaylistDetail({ playlist: adminPlaylist({ replaced: 3 }) }));
    expect(find('detail-gap')).toBeNull();
    expect(element.querySelectorAll('[data-testid="detail-counters"] b')[3].textContent).toBe('-');
    TestBed.resetTestingModule();
    expect(render(adminPlaylistDetail({ composition: { replaced: 3, duplicates: 0, missing: 0, overLimit: 0 } })).find('detail-gap')).toBeNull();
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

  it('la liste des muets pas en mémoire : l\'onglet sans nombre et un message ; pas de lien d\'origine', () => {
    const { find } = render();
    expect(find('detail-tab-silent')?.textContent).not.toContain('·');
    expect(find('muted-unavailable')).not.toBeNull();
    expect(find('detail-origin')).toBeNull();
  });

  it('« Exporter les muets (CSV) » est demandé à la page, sur PC comme sur téléphone', () => {
    const { click, host, fixture } = render(adminPlaylistDetail({ silent }));
    click('muted-export');
    host.wide.set(false);
    fixture.detectChanges();
    click('detail-export');
    expect(host.exports).toBe(2);
  });

  it('l\'onglet du pool n\'existe que s\'il y a un pool, avec son effectif', () => {
    const { element, find, click } = render(adminPlaylistDetail({
      pool: [{ artist: 'A', title: 'T', state: 'playable', ...poolBase }, { artist: 'B', title: 'muet', state: 'silent', ...poolBase }],
    }));
    expect(find('detail-tab-pool')?.textContent).toContain('2');
    click('detail-tab-pool');
    expect(element.querySelectorAll('[data-testid="detail-pool"] li')).toHaveLength(2);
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

  it('téléphone : la liste enlevée de l\'adresse (Retour du navigateur) revient à la fiche, le focus sur sa ligne', async () => {
    const { find, click, host, fixture } = render(adminPlaylistDetail({ silent }), false);
    click('detail-row-tracks');
    await fixture.whenStable();

    host.list.set(null);
    await fixture.whenStable();

    expect(find('detail-menu')).not.toBeNull();
    expect(document.activeElement).toBe(find('detail-row-tracks'));
  });

  it('une liste inconnue dans l\'adresse laisse la fiche telle qu\'à l\'ouverture', () => {
    const { find, host, fixture } = render(adminPlaylistDetail({ silent }));
    host.list.set('pool');
    fixture.detectChanges();
    expect(find('detail-tab-silent')?.getAttribute('aria-selected')).toBe('true');
  });

  it('téléphone : sans muet, pas de bouton d\'export sur la fiche', () => {
    const { find } = render(adminPlaylistDetail({ silent: [] }), false);
    expect(find('detail-export')).toBeNull();
  });

  it.each([
    { cas: 'liste en mémoire', detail: adminPlaylistDetail({ playlist: adminPlaylist({ kind: 'spotify' }), silent }), before: 5_000, after: 6_000 },
    { cas: 'Spotify à reconvertir : la conversion prend plus longtemps', detail: adminPlaylistDetail({ playlist: adminPlaylist({ kind: 'spotify' }), silent: null }), before: 19_000, after: 20_000 },
  ])('relance prise : la fiche se relit après un délai ($cas)', ({ detail, before, after }) => {
    vi.useFakeTimers();
    try {
      const { host, fixture } = render(detail);
      host.queued.set(true);
      fixture.detectChanges();

      vi.advanceTimersByTime(before);
      expect(host.reloads).toBe(0);
      vi.advanceTimersByTime(after - before);
      expect(host.reloads).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  describe('synchronisation des muets', () => {
    const running = adminPlaylistDetail({
      playlist: adminPlaylist({ silent: 3, searching: true }), search: { replaced: 1, withoutVersion: 0, left: 3, state: 'running', since: '2026-12-22T09:00:00Z' },
    });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    it('la carte est sur la fiche seulement quand il y a une recherche à suivre', () => {
      expect(render(running).find('silent-sync')).not.toBeNull();
      TestBed.resetTestingModule();
      expect(render().find('silent-sync')).toBeNull();
    });

    it('pendant la recherche, les muets ne se lisent pas en rouge', () => {
      const silentCount = (detail: AdminPlaylistDetail) => render(detail).element.querySelectorAll<HTMLElement>('[data-testid="detail-counters"] b')[2].style.color;
      expect(silentCount(running)).toBe('');
      TestBed.resetTestingModule();
      expect(silentCount(adminPlaylistDetail({ playlist: adminPlaylist({ silent: 3 }) }))).toBe('var(--color-fail)');
    });

    it('la fiche se relit toutes les 4 s tant que la recherche tourne, puis s\'arrête', () => {
      const { host, fixture } = render(running);
      vi.advanceTimersByTime(8_000);
      expect(host.polls).toBe(2);

      host.detail.set({ ...running, search: { ...running.search!, left: 0, state: 'done' } });
      fixture.detectChanges();
      vi.advanceTimersByTime(20_000);
      expect(host.polls).toBe(2);
    });

    it('une recherche arrêtée puis relancée : la fiche se relit encore trois fois tant qu\'elle ne repart pas', () => {
      const { host, fixture } = render({ ...running, search: { ...running.search!, state: 'stalled' } });
      host.queued.set(true);
      fixture.detectChanges();
      vi.advanceTimersByTime(6_000);
      expect(host.reloads).toBe(1);
      host.queued.set(false);
      for (let i = 0; i < 6; i++) {
        fixture.detectChanges();
        vi.advanceTimersByTime(10_000);
      }
      expect(host.polls).toBe(3);
    });

    it('onglet caché ou fiche fermée : plus aucune relecture', () => {
      const { host, fixture } = render(running);
      const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      vi.advanceTimersByTime(20_000);
      expect(host.polls).toBe(0);

      visibility.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      fixture.detectChanges();
      vi.advanceTimersByTime(4_000);
      expect(host.polls).toBe(1);

      fixture.destroy();
      vi.advanceTimersByTime(20_000);
      expect(host.polls).toBe(1);
    });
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

  it('le journal déjà lu n\'est pas redemandé à la réouverture de l\'onglet', () => {
    const { click, host } = render();
    host.history.set([]);

    click('detail-tab-history');

    expect(host.historyLoads).toBe(0);
  });

  it('masquer le titre : le bouton demande le masque, un titre masqué se lit barré et se rétablit', () => {
    const { host, find, click, fixture } = render();
    expect(find('detail-masked-title')).toBeNull();
    click('detail-mask');
    host.detail.set(adminPlaylistDetail({ playlist: adminPlaylist({ title: 'Gênant', titleMasked: true }) }));
    fixture.detectChanges();
    expect(find('detail-masked-title')?.textContent).toContain('Gênant');
    click('detail-mask');
    expect(host.masks).toEqual([true, false]);
  });

  it('masque en cours : bouton inactif ; refusé : le message', () => {
    const { host, find, fixture } = render();
    host.masking.set(true);
    host.maskError.set('errors.common.unknown');
    fixture.detectChanges();
    expect((find('detail-mask') as HTMLButtonElement).disabled).toBe(true);
    expect(find('detail-mask-error')).not.toBeNull();
  });
});

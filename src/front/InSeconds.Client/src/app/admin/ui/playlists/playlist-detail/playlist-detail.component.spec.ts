import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdminPlaylistDetail, PlaylistList } from '../../../domain/admin-playlist';
import { adminPlaylist, adminPlaylistDetail } from '../../../data-access/testing/fake-admin-playlists-api';
import { isTranslated } from '../../../domain/testing/translations';
import { renderHost } from '../../testing/host';
import { PlaylistDetailComponent } from './playlist-detail.component';

@Component({
  imports: [PlaylistDetailComponent],
  template: `<app-playlist-detail [detail]="detail()" [list]="list()" (listChosen)="list.set($event)" (reloadRequested)="reloads = reloads + 1" (replacementsRequested)="replacementRequests.push($event)" (pollRequested)="polls = polls + 1" [refreshing]="refreshing()" [refreshErrorKey]="refreshError()" [refreshQueued]="queued()" (refresh)="refreshes = refreshes + 1" [masking]="masking()" [maskErrorKey]="maskError()" (maskRequested)="masks.push($event)" />`,
})
class HostComponent {
  detail = signal<AdminPlaylistDetail>(adminPlaylistDetail());
  /** La liste ouverte : tenue par l'adresse dans la page, ici par l'hôte. */
  list = signal<PlaylistList | null>(null);
  reloads = 0;
  replacementRequests: number[] = [];
  polls = 0;
  refreshes = 0;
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

  function render(detail: AdminPlaylistDetail = adminPlaylistDetail()) {
    const rendered = renderHost(HostComponent);
    rendered.host.detail.set(detail);
    rendered.fixture.detectChanges();
    const find = (testId: string) => rendered.element.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const click = (testId: string) => {
      find(testId)!.click();
      rendered.fixture.detectChanges();
    };
    return { ...rendered, find, click };
  }

  const figures = (element: HTMLElement, card: string) => [...element.querySelectorAll(`[data-testid="${card}"] [data-testid^="figure-"] dd`)].map(dd => dd.textContent);

  it('les remplacés sont ceux de toute la playlist, et chaque titre annoncé a sa raison', () => {
    const { element, find } = render(adminPlaylistDetail({
      playlist: adminPlaylist({ announced: 444, playable: 416, silent: 0, replaced: 0 }), composition: { replaced: 102, duplicates: 27, missing: 1, overLimit: 0 },
    }));
    expect(figures(element, 'card-tracks')).toEqual(['416', '0', '1']);
    expect(find('detail-announced')?.textContent).toContain('admin.playlists.detail.announced.other');
    expect(find('detail-replacements')?.textContent).toContain('admin.playlists.detail.viewReplacements.other');
    expect([...element.querySelectorAll('[data-testid="detail-gap"]')].map(p => p.textContent!.trim())).toEqual(['admin.playlists.detail.gap.duplicates.other']);
  });

  it('« Voir ses N remplacements » ouvre la revue de cette playlist', () => {
    const { host, click } = render(adminPlaylistDetail({ playlist: adminPlaylist({ id: 7 }), composition: { replaced: 102, duplicates: 0, missing: 0, overLimit: 0 } }));
    click('detail-replacements');
    expect(host.replacementRequests).toEqual([7]);
  });

  it.each([
    { cas: 'aucun remplacé', composition: { replaced: 0, duplicates: 0, missing: 0, overLimit: 0 }, missing: '0' },
    { cas: 'liste pas en mémoire', composition: null, missing: '-' },
  ])('$cas : ni remplacements, ni écart', ({ composition, missing }) => {
    const { element, find } = render(adminPlaylistDetail({ composition }));
    expect(find('detail-replacements')).toBeNull();
    expect(find('detail-gap')).toBeNull();
    expect(figures(element, 'card-tracks')[2]).toBe(missing);
  });

  it('montre le déposant, le lien d\'origine, les parties et les vérifications', () => {
    const { element, find } = render(adminPlaylistDetail({ playlist: adminPlaylist({ creatorPseudo: 'Alice', sentSilent: 2, sessions: 1200, challenges: 3, stale: true }), originUrl: 'https://www.deezer.com/playlist/1' }));
    expect(find('detail-owner')?.textContent).toContain('Alice');
    const link = find('detail-origin') as HTMLAnchorElement;
    expect([link.href, link.target]).toEqual(['https://www.deezer.com/playlist/1', '_blank']);
    expect(link.rel).toContain('noopener');
    expect(figures(element, 'card-games').map(text => text?.replace(/\s/g, ' '))).toEqual(['1 200', '1', '1']);
    expect(find('detail-draws')?.textContent).toBe('3');
    expect(find('detail-alert')).not.toBeNull();
    expect(find('detail-checked')?.textContent).toContain('20/12/2026 09:00');
    expect(find('detail-checked')?.style.color).toBe('var(--color-warn)');
    expect(find('detail-next')?.textContent).toContain('21/12/2026 09:00');
  });

  it('chaque chiffre a son libellé, au singulier comme au pluriel', () => {
    for (const name of ['playable', 'silent', 'missing', 'games', 'finished', 'abandoned']) {
      for (const key of [name, `${name}One`]) expect(isTranslated(`admin.playlists.figures.${key}`)).toEqual({ fr: true, en: true });
    }
    for (const key of ['announced.one', 'announced.other', 'tracks', 'checks']) expect(isTranslated(`admin.playlists.detail.${key}`)).toEqual({ fr: true, en: true });
  });

  it('chaque carte demande sa liste, et porte un liseré quand elle est ouverte', () => {
    const { host, find, click, fixture } = render(adminPlaylistDetail({ silent, pool: [{ artist: 'A', title: 'T', state: 'playable', ...poolBase }] }));
    const open = (card: string) => {
      find(card)!.querySelector<HTMLElement>('[data-testid="open-detail"]')!.click();
      fixture.detectChanges();
      return host.list();
    };
    expect(open('card-tracks')).toBe('silent');
    expect(find('card-tracks')?.style.borderColor).toBe('var(--text-hi)');
    expect(open('card-checks')).toBe('history');
    click('open-tracks');
    expect(host.list()).toBe('tracks');
    expect(find('card-games')?.style.borderColor).toBe('var(--text-hi)');
    click('open-pool');
    expect(host.list()).toBe('pool');
    expect(find('open-pool')?.getAttribute('aria-pressed')).toBe('true');
    expect(find('card-tracks')?.style.borderColor).toBe('var(--text-hi)');
    expect(find('card-tracks')?.querySelector('[data-testid="open-detail"]')?.getAttribute('aria-pressed')).toBe('false');
  });

  it.each([
    { cas: 'aucun muet', detail: { silent: [] }, shown: false },
    { cas: 'liste pas en mémoire, mais des muets connus', detail: { silent: null, playlist: adminPlaylist({ silent: 3 }) }, shown: true },
    { cas: 'liste pas en mémoire, aucun muet', detail: { silent: null, playlist: adminPlaylist({ silent: 0 }) }, shown: false },
  ])('« Détail » des morceaux : $cas', ({ detail, shown }) => {
    const { find } = render(adminPlaylistDetail(detail));
    expect(find('card-tracks')!.querySelector('[data-testid="open-detail"]') !== null).toBe(shown);
    expect(find('open-pool')).toBeNull();
  });

  it.each([
    { cas: 'liste en mémoire', detail: adminPlaylistDetail({ playlist: adminPlaylist({ kind: 'spotify' }), silent }), before: 5_000, after: 6_000 },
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

  it.each(['spotify', 'apple_music'] as const)('relance d\'une playlist %s à reconvertir : la fiche se relit jusqu\'à voir la liste, puis une dernière fois', kind => {
    vi.useFakeTimers();
    try {
      const missing = adminPlaylistDetail({ playlist: adminPlaylist({ kind }), silent: null });
      const { host, fixture, find } = render(missing);
      host.queued.set(true);
      fixture.detectChanges();
      expect(find('detail-refresh-queued')?.textContent).toContain('admin.playlists.detail.conversionQueued');

      vi.advanceTimersByTime(60_000);
      expect([host.polls, host.reloads]).toEqual([3, 0]);
      host.detail.set({ ...missing, silent: [] });
      fixture.detectChanges();
      vi.advanceTimersByTime(20_000);
      expect([host.polls, host.reloads]).toEqual([3, 1]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('une conversion qui n\'aboutit pas : les relectures s\'arrêtent', () => {
    vi.useFakeTimers();
    try {
      const { host, fixture } = render(adminPlaylistDetail({ playlist: adminPlaylist({ kind: 'apple_music' }), silent: null }));
      host.queued.set(true);
      fixture.detectChanges();
      vi.advanceTimersByTime(3_600_000);
      expect([host.polls, host.reloads]).toEqual([17, 1]);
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
      const silentCount = (detail: AdminPlaylistDetail) => render(detail).element.querySelectorAll<HTMLElement>('[data-testid="figure-silent"] dd')[0].style.color;
      expect(silentCount(running)).toBe('var(--text-hi)');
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

import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { FileDownload } from '../../../core/download/file-download';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { flushMicrotasks } from '../../../core/testing/settle';
import { AdminPlaylistsStore } from '../../data-access/playlists.store';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { FakeAdminPlaylistsApi, adminPlaylist, adminPlaylistDetail, fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from '../../data-access/testing/fake-admin-playlists-api';
import { isTranslated } from '../../domain/testing/translations';
import { fakeDetailRouting } from '../testing/fake-detail-routing';
import { PlaylistPage } from './playlist.page';

describe('PlaylistPage', () => {
  const silent = [{ artist: 'Kavinsky', title: 'Nightcall', reason: 'refused' as const }, { artist: '=cmd', title: 'U' }];
  const rock = adminPlaylistDetail({ playlist: adminPlaylist({ id: 2, title: 'Rock', shownTitle: 'Rock', silent: 2 }), silent });
  let api: FakeAdminPlaylistsApi;

  async function render(options: { api?: Partial<FakeAdminPlaylistsApi>; wide?: boolean; query?: Record<string, string> } = {}) {
    api = fakeAdminPlaylistsApi({ find: vi.fn(async () => rock), ...options.api });
    const routing = fakeDetailRouting(options.query);
    const download = { saveText: vi.fn() };
    const params$ = new BehaviorSubject(convertToParamMap({ id: '2' }));
    TestBed.configureTestingModule({ providers: [
      provideRouter([]), provideTranslateService(), provideAdminPlaylistsApiFake(api), AdminPlaylistsStore, { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
      { provide: Location, useFactory: () => Object.assign(Object.create(null), routing.location) }, { provide: FileDownload, useValue: download },
      { provide: ActivatedRoute, useValue: { ...routing.route, paramMap: params$, snapshot: { ...routing.route.snapshot, paramMap: params$.value } } },
    ] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockImplementation(routing.router.navigate as never);
    const fixture = TestBed.createComponent(PlaylistPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await flushMicrotasks();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    await settle();
    const find = (testId: string) => element.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
    const click = async (testId: string, card?: string) => {
      (card ? find(card)! : element).querySelector<HTMLElement>(`[data-testid="${testId}"]`)!.click();
      await settle();
    };
    return { fixture, element, settle, find, click, navigate, routing, download, store: TestBed.inject(AdminPlaylistsStore), goTo: async (id: string) => { params$.next(convertToParamMap({ id })); await settle(); } };
  }

  it('lit la fiche seule, sans la liste, feuille fermée', async () => {
    const { find } = await render();
    expect(api.find).toHaveBeenCalledExactlyOnceWith(2);
    expect(api.list).not.toHaveBeenCalled();
    expect(find('playlist-title')?.textContent).toBe('Rock');
    expect(find('back-to-playlists')?.getAttribute('href')).toBe('/admin/playlists');
    expect(find('admin-detail')).toBeNull();
  });

  it('un échec de lecture se réessaie', async () => {
    const failing = vi.fn().mockRejectedValueOnce(problem(500, 'common.unexpected')).mockResolvedValue(rock);
    const { find, click } = await render({ api: { find: failing } });
    expect(find('admin-load-error')).not.toBeNull();
    await click('admin-retry');
    expect(find('playlist-title')).not.toBeNull();
  });

  it('une playlist introuvable le dit, sans « Réessayer »', async () => {
    const { find } = await render({ api: { find: vi.fn(() => Promise.reject(problem(404, 'playlists.challenge_not_found'))) } });
    expect(find('playlist-unknown')).not.toBeNull();
    expect(find('admin-retry')).toBeNull();
    expect(isTranslated('admin.playlists.unknown')).toEqual({ fr: true, en: true });
  });

  it('une relecture en panne garde la fiche et le dit ; une playlist disparue la retire', async () => {
    const reread = vi.fn().mockResolvedValueOnce(rock).mockRejectedValueOnce(problem(503, 'server.error')).mockRejectedValue(problem(404, 'playlists.challenge_not_found'));
    const { find, click } = await render({ api: { find: reread } });
    await TestBed.inject(AdminPlaylistsStore).reloadDetail();
    TestBed.tick();
    expect(find('playlist-title')).not.toBeNull();
    await click('admin-retry');
    expect(find('playlist-title')).toBeNull();
    expect(find('playlist-unknown')).not.toBeNull();
  });

  it('« Détail » ouvre les lignes d\'une carte dans l\'adresse, Retour les referme', async () => {
    const { find, click, routing, settle } = await render();
    await click('open-detail', 'card-tracks');
    expect(routing.query()).toEqual({ detail: 'silent' });
    expect(find('admin-detail')?.getAttribute('role')).toBe('complementary');
    expect(find('admin-detail-title')?.textContent).toContain('Rock');
    expect(find('detail-silent')).not.toBeNull();

    await click('open-tracks');
    expect(routing.query()).toEqual({ detail: 'tracks' });
    expect(find('detail-tracks')).not.toBeNull();

    routing.location.back();
    await settle();
    expect(find('admin-detail')).toBeNull();
  });

  it('téléphone : la feuille est un dialogue plein écran', async () => {
    const { find } = await render({ wide: false, query: { detail: 'tracks' } });
    expect(find('admin-detail')?.getAttribute('role')).toBe('dialog');
  });

  it('une liste inconnue, ou que cette playlist n\'a pas, n\'ouvre rien', async () => {
    expect((await render({ query: { detail: 'pool' } })).find('admin-detail')).toBeNull();
  });

  it('un lien vers l\'historique lit le journal', async () => {
    const { find } = await render({ query: { detail: 'history' } });
    expect(api.history).toHaveBeenCalledWith(2);
    expect(find('history-empty')).not.toBeNull();
  });

  it('l\'export écrit tous les muets, quelle que soit la recherche, ou les KO seuls', async () => {
    const { find, click, settle, download } = await render({ query: { detail: 'silent' } });
    const search = find('muted-search') as HTMLInputElement;
    search.value = 'night';
    search.dispatchEvent(new Event('input'));
    await settle();

    await click('muted-export');
    expect(download.saveText).toHaveBeenCalledWith(expect.stringMatching(/^inseconds-muets-rock-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('"Kavinsky";"Nightcall"'), 'text/csv;charset=utf-8');
    expect(download.saveText.mock.calls[0][1]).toContain('"\'=cmd";"U"');

    await click('muted-export-ko');
    expect(download.saveText.mock.calls[1][1]).toContain('Kavinsky');
    expect(download.saveText.mock.calls[1][1]).not.toContain('cmd');
  });

  it('« Voir ses N remplacements » ouvre la revue limitée à cette playlist', async () => {
    const replaced = { ...rock, composition: { replaced: 12, duplicates: 0, missing: 0, overLimit: 0 } };
    const { click, navigate } = await render({ api: { find: vi.fn(async () => replaced) } });
    await click('detail-replacements');
    expect(navigate).toHaveBeenLastCalledWith(['/admin/remplacements'], { queryParams: { playlist: 2 } });
  });

  it('« Actualiser » : la fiche et le journal déjà lu se relisent quelques secondes après', async () => {
    const { element, fixture } = await render({ query: { detail: 'history' } });
    vi.useFakeTimers();
    try {
      element.querySelector<HTMLElement>('[data-testid="detail-refresh"]')!.click();
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      await vi.advanceTimersByTimeAsync(6_000);
      expect(api.refresh).toHaveBeenCalledWith(2);
      expect(api.find).toHaveBeenCalledTimes(2);
      expect(api.history).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('un refus d\'« Actualiser » ou du masque se lit sur la page', async () => {
    const { click, find } = await render({ api: { refresh: vi.fn(() => Promise.reject(problem(429, 'playlists.refresh_too_soon'))), setTitleMasked: vi.fn(() => Promise.reject(problem(500, 'common.unexpected'))) } });
    await click('detail-refresh');
    expect(find('detail-refresh-error')).not.toBeNull();
    await click('detail-mask');
    expect(api.setTitleMasked).toHaveBeenCalledWith(2, true);
    expect(find('detail-mask-error')).not.toBeNull();
  });

  it('une autre playlist se lit à la place ; la page quittée, la fiche se referme', async () => {
    const { goTo, fixture, store } = await render();
    await goTo('3');
    expect(api.find).toHaveBeenLastCalledWith(3);
    fixture.destroy();
    expect(store.selectedId()).toBeNull();
  });
});

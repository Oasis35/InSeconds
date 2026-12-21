import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { FakeAdminPlaylistsApi, adminPlaylist, adminPlaylistDetail, fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from '../../data-access/testing/fake-admin-playlists-api';
import { AdminPlaylist } from '../../domain/admin-playlist';
import { PlaylistsPage } from './playlists.page';

describe('PlaylistsPage', () => {
  const ok = adminPlaylist({ id: 1, title: 'Années 80', creatorPseudo: 'Alice' });
  const ko = adminPlaylist({ id: 2, title: 'Rock', creatorPseudo: 'Paul', kind: 'spotify', problem: true, silent: 3 });
  const other = adminPlaylist({ id: 3, title: 'Jazz', creatorPseudo: 'Paul', problem: true, silent: 1 });

  let api: FakeAdminPlaylistsApi;
  let router: { navigate: ReturnType<typeof vi.fn> };
  let location: { back: ReturnType<typeof vi.fn> };
  let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  async function render(options: { playlists?: AdminPlaylist[]; api?: Partial<FakeAdminPlaylistsApi>; wide?: boolean; query?: Record<string, string> } = {}) {
    api = fakeAdminPlaylistsApi({ list: vi.fn(async () => options.playlists ?? [ok, ko, other]), ...options.api });
    const query = new Map(Object.entries(options.query ?? {}));
    params$ = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    router = {
      navigate: vi.fn(async (_commands: unknown, extras: { queryParams?: Record<string, unknown> }) => {
        if (extras.queryParams && 'playlist' in extras.queryParams) {
          const value = extras.queryParams['playlist'];
          if (value === null) query.delete('playlist'); else query.set('playlist', String(value));
          params$.next(convertToParamMap(Object.fromEntries(query)));
        }
        return true;
      }),
    };
    location = { back: vi.fn(() => { query.delete('playlist'); params$.next(convertToParamMap(Object.fromEntries(query))); }) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideAdminPlaylistsApiFake(api), { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
        { provide: Router, useValue: router }, { provide: Location, useValue: location },
        { provide: ActivatedRoute, useValue: { queryParamMap: params$, snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
      ],
    });
    const fixture = TestBed.createComponent(PlaylistsPage);
    const element = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      await fixture.whenStable();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const rows = () => element.querySelectorAll('[data-testid="admin-playlist"]');
    const click = async (selector: string, index = 0) => {
      (element.querySelectorAll(selector)[index] as HTMLElement).click();
      await settle();
    };
    return { fixture, element, settle, rows, click };
  }

  it('charge la liste à l\'ouverture et montre une ligne par playlist', async () => {
    const { rows, element } = await render();
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(rows()).toHaveLength(3);
    expect(element.querySelector('[data-testid="playlists-count"]')?.textContent).toContain('3 / 3');
  });

  it('aucune playlist : un état vide', async () => {
    const { element } = await render({ playlists: [] });
    expect(element.querySelector('[data-testid="admin-empty-state"]')).not.toBeNull();
  });

  it('un échec de lecture se montre, « Réessayer » relit', async () => {
    const { element, click } = await render({ api: { list: vi.fn().mockRejectedValueOnce(problem(500, 'internal')).mockResolvedValue([ok]) } });
    expect(element.querySelector('[data-testid="admin-load-error"]')).not.toBeNull();
    await click('[data-testid="admin-load-error"] button');
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('la recherche filtre par titre ou par pseudo', async () => {
    const { element, rows, settle } = await render();
    const input = element.querySelector('#playlists-filter-text') as HTMLInputElement;
    input.value = 'alice';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toHaveLength(1);
    input.value = 'paul';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toHaveLength(2);
  });

  it('la vue « En problème » ne garde que les playlists en problème', async () => {
    const { rows, click } = await render();
    await click('[data-testid="view-chip"]', 1);
    expect(rows()).toHaveLength(2);
  });

  it('« Par déposant » filtre sur les playlists d\'un pseudo, la croix le relâche', async () => {
    const { element, rows, click } = await render();
    await click('[data-testid="owners-toggle"]');
    expect(element.querySelector('[data-testid="admin-owner-list"]')?.textContent).toContain('Paul');
    await click('[data-testid="owner-choice"]');
    expect(rows()).toHaveLength(2);
    expect(element.querySelector('[data-testid="admin-owner-list"]')).toBeNull();
    await click('[data-testid="owner-clear"]');
    expect(rows()).toHaveLength(3);
  });

  it('aucun résultat : « Effacer les filtres » remet toute la liste', async () => {
    const { element, rows, click, settle } = await render();
    const input = element.querySelector('#playlists-filter-text') as HTMLInputElement;
    input.value = 'zzz';
    input.dispatchEvent(new Event('input'));
    await settle();
    expect(rows()).toHaveLength(0);
    await click('[data-testid="admin-empty-action"]');
    expect(rows()).toHaveLength(3);
  });

  it('ouvrir une playlist met son identifiant dans l\'adresse et lit sa fiche', async () => {
    const find = vi.fn(async () => adminPlaylistDetail({ playlist: ko }));
    const { element, click } = await render({ api: { find } });
    await click('[data-testid="open-playlist"]', 1);
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { playlist: '2' } }));
    expect(find).toHaveBeenCalledWith(2);
    expect(element.querySelector('app-admin-detail [data-testid="admin-playlist-detail"]')).not.toBeNull();
  });

  it('un lien vers une playlist inconnue referme la feuille', async () => {
    await render({ query: { playlist: '99' } });
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { playlist: null } }));
  });
});

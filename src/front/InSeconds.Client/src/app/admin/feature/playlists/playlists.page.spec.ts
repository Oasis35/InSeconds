import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { FileDownload } from '../../../core/download/file-download';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { FakeAdminPlaylistsApi, adminDeletedPlaylist, adminPlaylist, adminPlaylistDetail, fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from '../../data-access/testing/fake-admin-playlists-api';
import { AdminPlaylist } from '../../domain/admin-playlist';
import { fakeDetailRouting } from '../testing/fake-detail-routing';
import { PlaylistsPage } from './playlists.page';

describe('PlaylistsPage', () => {
  const ok = adminPlaylist({ id: 1, title: 'Années 80', creatorPseudo: 'Alice' });
  const ko = adminPlaylist({ id: 2, title: 'Rock', creatorPseudo: 'Paul', kind: 'spotify', problem: true, silent: 3 });
  const other = adminPlaylist({ id: 3, title: 'Jazz', creatorPseudo: 'Paul', problem: true, silent: 1 });

  let api: FakeAdminPlaylistsApi;
  let router: ReturnType<typeof fakeDetailRouting>['router'];
  let location: ReturnType<typeof fakeDetailRouting>['location'];
  let query: ReturnType<typeof fakeDetailRouting>['query'];
  let download: { saveText: ReturnType<typeof vi.fn> };
  let confirmAnswer: boolean;

  async function render(options: { playlists?: AdminPlaylist[]; api?: Partial<FakeAdminPlaylistsApi>; wide?: boolean; query?: Record<string, string> } = {}) {
    api = fakeAdminPlaylistsApi({ list: vi.fn(async () => options.playlists ?? [ok, ko, other]), ...options.api });
    const routing = fakeDetailRouting(options.query);
    ({ router, location, query } = routing);
    download = { saveText: vi.fn() };
    confirmAnswer = true;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideAdminPlaylistsApiFake(api), { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
        { provide: Router, useValue: router }, { provide: Location, useValue: location },
        { provide: ActivatedRoute, useValue: routing.route }, { provide: FileDownload, useValue: download }, { provide: ModalService, useValue: { confirm: vi.fn(async () => confirmAnswer) } },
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

  it('la fréquentation est au-dessus de la liste ; son échec se réessaie sans cacher la liste', async () => {
    const { element, rows, click } = await render({ api: { activity: vi.fn().mockRejectedValueOnce(problem(500, 'internal')).mockResolvedValue({ today: { day: '2026-12-27', games: 5, finished: 1, players: 2, extra: 3 }, days: [] }) } });
    expect(rows()).toHaveLength(3);
    await click('[data-testid="playlists-activity"] [data-testid="admin-load-error"] button');
    expect(element.querySelector('[data-testid="today-games"] p')?.textContent).toBe('5');
    expect(element.querySelector('[data-testid="playlists-activity"]')!.compareDocumentPosition(element.querySelector('[data-testid="admin-playlists-page"]')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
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
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { playlist: '2', liste: null }, replaceUrl: false }));
    expect(find).toHaveBeenCalledWith(2);
    expect(element.querySelector('app-admin-detail [data-testid="admin-playlist-detail"]')).not.toBeNull();
  });

  it('« Voir ses N remplacements » ouvre la revue des remplacements limitée à cette playlist', async () => {
    const find = vi.fn(async () => adminPlaylistDetail({ playlist: ko, composition: { replaced: 12, duplicates: 0, missing: 0, overLimit: 0 } }));
    const { click } = await render({ api: { find }, query: { playlist: '2' } });

    await click('[data-testid="detail-replacements"]');

    expect(router.navigate).toHaveBeenLastCalledWith(['/admin/remplacements'], { queryParams: { playlist: 2 } });
  });

  it('un lien vers une playlist inconnue referme la feuille', async () => {
    await render({ query: { playlist: '99' } });
    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { playlist: null, liste: null } }));
  });

  it('PC : la fiche est une colonne de la page ; téléphone : une feuille plein écran', async () => {
    const wide = await render({ query: { playlist: '2' } });
    expect(wide.element.querySelector('[data-testid="admin-detail"]')?.getAttribute('role')).toBe('complementary');
    expect(wide.element.querySelector('[data-testid="detail-tab-silent"]')).not.toBeNull();
    TestBed.resetTestingModule();

    const narrow = await render({ query: { playlist: '2' }, wide: false });
    expect(narrow.element.querySelector('[data-testid="admin-detail"]')?.getAttribute('role')).toBe('dialog');
    expect(narrow.element.querySelector('[data-testid="detail-menu"]')).not.toBeNull();
  });

  it('téléphone : Retour du navigateur depuis une liste revient à la fiche, puis ferme la fiche', async () => {
    const { element, click, settle } = await render({ wide: false });
    await click('[data-testid="open-playlist"]', 1);
    await click('[data-testid="detail-row-tracks"]');
    expect(query()).toEqual({ playlist: '2', liste: 'tracks' });
    expect(element.querySelector('[data-testid="detail-tracks"]')).not.toBeNull();

    location.back();
    await settle();
    expect(element.querySelector('[data-testid="detail-menu"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="detail-tracks"]')).toBeNull();

    location.back();
    await settle();
    expect(element.querySelector('[data-testid="admin-detail"]')).toBeNull();
  });

  it('PC : un onglet reste dans la même adresse d\'historique, une autre playlist revient aux muets', async () => {
    const { element, click } = await render();
    await click('[data-testid="open-playlist"]', 1);
    await click('[data-testid="detail-tab-tracks"]');
    expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { liste: 'tracks' }, replaceUrl: true }));

    await click('[data-testid="open-playlist"]', 2);

    expect(query()).toEqual({ playlist: '3' });
    expect(element.querySelector('[data-testid="detail-tab-silent"]')?.getAttribute('aria-selected')).toBe('true');
  });

  it('un lien vers l\'historique lit le journal de la playlist', async () => {
    await render({ query: { playlist: '2', liste: 'history' } });
    expect(api.history).toHaveBeenCalledWith(2);
  });

  it('« Exporter les muets (CSV) » écrit tous les muets de la playlist ouverte, quelle que soit la recherche', async () => {
    const silent = [{ artist: 'Kavinsky', title: 'Nightcall' }, { artist: '=cmd', title: 'U' }];
    const find = vi.fn(async () => adminPlaylistDetail({ playlist: ko, silent }));
    const { element, click, settle } = await render({ api: { find }, query: { playlist: '2' } });
    const search = element.querySelector<HTMLInputElement>('[data-testid="muted-search"]')!;
    search.value = 'night';
    search.dispatchEvent(new Event('input'));
    await settle();

    await click('[data-testid="muted-export"]');

    expect(download.saveText).toHaveBeenCalledWith(expect.stringMatching(/^inseconds-muets-rock-\d{4}-\d{2}-\d{2}\.csv$/), expect.stringContaining('"Kavinsky";"Nightcall"'), 'text/csv;charset=utf-8');
    expect(download.saveText.mock.calls[0][1]).toContain('"\'=cmd";"U"');
  });

  it('l\'onglet Historique lit le journal de la playlist ouverte', async () => {
    const { element, click } = await render({ query: { playlist: '2' } });
    await click('[data-testid="detail-tab-history"]');
    expect(api.history).toHaveBeenCalledWith(2);
    expect(element.querySelector('[data-testid="history-empty"]')).not.toBeNull();
  });

  it('la puce « Supprimées » n\'existe que s\'il y en a, avec leur nombre', async () => {
    const without = await render();
    expect(without.element.querySelector('[data-testid="deleted-chip"]')).toBeNull();

    TestBed.resetTestingModule();
    const { element } = await render({ api: { deleted: vi.fn(async () => [adminDeletedPlaylist({ playlistId: 7 }), adminDeletedPlaylist({ playlistId: 8, title: null })]) } });
    expect(element.querySelector('[data-testid="deleted-chip"]')?.textContent).toContain('2');
  });

  it('la puce montre les supprimées à la place des playlists, sans pseudo', async () => {
    const { element, click } = await render({ api: { deleted: vi.fn(async () => [adminDeletedPlaylist({ playlistId: 7, title: 'Vieux tubes' })]) } });

    await click('[data-testid="deleted-chip"]');

    expect(element.querySelectorAll('[data-testid="admin-playlist"]')).toHaveLength(0);
    expect(element.querySelectorAll('[data-testid="deleted-row"]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="deleted-title"]')?.textContent).toContain('Vieux tubes');
    expect(element.textContent).not.toContain('Alice');
  });

  it('« Supprimer définitivement » confirme puis efface ; sans confirmation, rien n\'est effacé', async () => {
    const eraseDeleted = vi.fn(async () => undefined);
    const { element, click } = await render({ api: { deleted: vi.fn(async () => [adminDeletedPlaylist({ playlistId: 7 })]), eraseDeleted } });
    await click('[data-testid="deleted-chip"]');

    confirmAnswer = false;
    await click('[data-testid="deleted-erase"]');
    expect(eraseDeleted).not.toHaveBeenCalled();

    confirmAnswer = true;
    await click('[data-testid="deleted-erase"]');
    expect(eraseDeleted).toHaveBeenCalledWith(7);
    expect(element.querySelector('[data-testid="deleted-row"]')).toBeNull();
    expect(element.querySelectorAll('[data-testid="admin-playlist"]')).toHaveLength(3);
  });

  it('un autre filtre de vue ramène à la liste des playlists', async () => {
    const { element, click } = await render({ api: { deleted: vi.fn(async () => [adminDeletedPlaylist()]) } });
    await click('[data-testid="deleted-chip"]');

    await click('[data-testid="view-chip"]');

    expect(element.querySelector('[data-testid="deleted-row"]')).toBeNull();
    expect(element.querySelectorAll('[data-testid="admin-playlist"]')).toHaveLength(3);
  });
});

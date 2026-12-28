import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { AdminPlaylistsStore } from '../../data-access/playlists.store';
import { FakeAdminPlaylistsApi, adminDeletedPlaylist, adminPlaylist, fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from '../../data-access/testing/fake-admin-playlists-api';
import { AdminPlaylist } from '../../domain/admin-playlist';
import { PlaylistsPage } from './playlists.page';

describe('PlaylistsPage', () => {
  const ok = adminPlaylist({ id: 1, title: 'Années 80', creatorPseudo: 'Alice' });
  const ko = adminPlaylist({ id: 2, title: 'Rock', creatorPseudo: 'Paul', kind: 'spotify', problem: true, silent: 3 });
  const other = adminPlaylist({ id: 3, title: 'Jazz', creatorPseudo: 'Paul', problem: true, silent: 1 });

  let api: FakeAdminPlaylistsApi;
  let router: { navigate: ReturnType<typeof vi.fn> };
  let confirmAnswer: boolean;

  async function render(options: { playlists?: AdminPlaylist[]; api?: Partial<FakeAdminPlaylistsApi> } = {}) {
    api = fakeAdminPlaylistsApi({ list: vi.fn(async () => options.playlists ?? [ok, ko, other]), ...options.api });
    router = { navigate: vi.fn(async () => true) };
    confirmAnswer = true;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideAdminPlaylistsApiFake(api), AdminPlaylistsStore, { provide: Router, useValue: router }, { provide: ModalService, useValue: { confirm: vi.fn(async () => confirmAnswer) } },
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

  it('choisir une playlist ouvre sa page', async () => {
    const { click } = await render();
    await click('[data-testid="open-playlist"]', 1);
    expect(router.navigate).toHaveBeenCalledExactlyOnceWith(['/admin/playlists', 2]);
    expect(api.find).not.toHaveBeenCalled();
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

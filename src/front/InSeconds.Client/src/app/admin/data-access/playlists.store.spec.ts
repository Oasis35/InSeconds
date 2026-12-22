import { TestBed } from '@angular/core/testing';
import { problem } from './testing/fake-catalogue-api';
import { FakeAdminPlaylistsApi, adminPlaylist, adminRefreshRun, adminPlaylistDetail, fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from './testing/fake-admin-playlists-api';
import { AdminPlaylistsStore } from './playlists.store';

describe('AdminPlaylistsStore', () => {
  let api: FakeAdminPlaylistsApi;

  function create(overrides: Partial<FakeAdminPlaylistsApi> = {}) {
    api = fakeAdminPlaylistsApi({ list: vi.fn(async () => [adminPlaylist({ id: 1, problem: true }), adminPlaylist({ id: 2, creatorPseudo: 'Bob' })]), ...overrides });
    TestBed.configureTestingModule({ providers: [provideAdminPlaylistsApiFake(api), AdminPlaylistsStore] });
    return TestBed.inject(AdminPlaylistsStore);
  }

  it('charge la liste et compte les playlists en problème', async () => {
    const store = create();
    await store.load();
    expect(store.isFulfilled()).toBe(true);
    expect(store.playlists()).toHaveLength(2);
    expect(store.problemCount()).toBe(1);
    expect(store.owners().map(o => o.pseudo)).toEqual(['Alice', 'Bob']);
  });

  it('un échec de lecture se garde, et se réessaie', async () => {
    const list = vi.fn().mockRejectedValueOnce(problem(500, 'internal')).mockResolvedValue([adminPlaylist()]);
    const store = create({ list });
    await store.load();
    expect(store.error()).not.toBeNull();
    await store.load();
    expect(store.error()).toBeNull();
    expect(store.playlists()).toHaveLength(1);
  });

  it('filtre par déposant puis efface les filtres', async () => {
    const store = create();
    await store.load();
    store.setOwner('Bob');
    expect(store.filtered().map(p => p.id)).toEqual([2]);
    expect(store.hasFilters()).toBe(true);
    store.clearFilters();
    expect(store.filtered()).toHaveLength(2);
    expect(store.hasFilters()).toBe(false);
  });

  it('lit la fiche de la playlist ouverte, la ferme avec null', async () => {
    const store = create({ find: vi.fn(async () => adminPlaylistDetail()) });
    await store.load();
    await store.show(1);
    expect(api.find).toHaveBeenCalledWith(1);
    expect(store.selectedDetail()?.detail?.tracks).toHaveLength(1);
    await store.show(null);
    expect(store.selectedDetail()).toBeNull();
  });

  it('un échec de lecture de la fiche s\'affiche, « Réessayer » la relit', async () => {
    const find = vi.fn().mockRejectedValueOnce(problem(404, 'playlists.challenge_not_found')).mockResolvedValue(adminPlaylistDetail());
    const store = create({ find });
    await store.show(1);
    expect(store.selectedDetail()?.status).toBe('error');
    await store.reloadDetail();
    expect(store.selectedDetail()?.status).toBe('idle');
    expect(store.selectedDetail()?.detail).not.toBeNull();
  });

  it('« Actualiser » relance la playlist ouverte et annonce la mise à jour', async () => {
    const store = create();
    await store.show(1);
    await store.refresh();
    expect(api.refresh).toHaveBeenCalledWith(1);
    expect(store.selectedDetail()?.refreshQueued).toBe(true);
    expect(store.selectedDetail()?.refreshError).toBeNull();
  });

  it('un refus de la relance (trop tôt) se garde, sans rien annoncer', async () => {
    const store = create({ refresh: vi.fn().mockRejectedValue(problem(429, 'playlists.refresh_too_soon')) });
    await store.show(1);
    await store.refresh();
    expect(store.selectedDetail()?.refreshQueued).toBe(false);
    expect(store.selectedDetail()?.refreshError?.code).toBe('playlists.refresh_too_soon');
  });

  it('rien à relancer sans fiche ouverte', async () => {
    const store = create();
    await store.refresh();
    expect(api.refresh).not.toHaveBeenCalled();
  });

  it('lit le journal de la playlist ouverte, puis le détail d\'une ligne', async () => {
    const store = create({ history: vi.fn(async () => [adminRefreshRun({ id: 5, changedTracks: 1 })]) });
    await store.show(1);
    await store.loadHistory();
    expect(api.history).toHaveBeenCalledWith(1);
    expect(store.journal().runs?.map(r => r.id)).toEqual([5]);

    await store.openRun(5);
    expect(api.run).toHaveBeenCalledWith(1, 5);
    expect(store.journal().runDetail?.run.id).toBe(5);

    await store.openRun(null);
    expect(store.journal().runDetail).toBeNull();
  });

  it('un échec de lecture du journal se garde ; changer de playlist vide le journal', async () => {
    const history = vi.fn().mockRejectedValueOnce(problem(500, 'internal')).mockResolvedValue([adminRefreshRun()]);
    const store = create({ history });
    await store.show(1);
    await store.loadHistory();
    expect(store.journal().status).toBe('error');
    await store.loadHistory();
    expect(store.journal().runs).toHaveLength(1);
    await store.show(2);
    expect(store.journal().runs).toBeNull();
  });

  it('relire la fiche de la même playlist garde son journal', async () => {
    const store = create({ history: vi.fn(async () => [adminRefreshRun()]) });
    await store.show(1);
    await store.loadHistory();
    await store.reloadDetail();
    expect(store.journal().runs).toHaveLength(1);
  });
});

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { problem } from './testing/fake-catalogue-api';
import { FakeAdminPlaylistsApi, adminDeletedPlaylist, adminPlaylist, adminRefreshRun, adminPlaylistDetail, fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from './testing/fake-admin-playlists-api';
import { AdminPlaylistDetail } from '../domain/admin-playlist';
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

  it('revenir à la liste la relit sans la vider', async () => {
    const list = vi.fn().mockResolvedValueOnce([adminPlaylist({ id: 1 })]).mockResolvedValueOnce([adminPlaylist({ id: 1 }), adminPlaylist({ id: 2 })]);
    const store = create({ list });
    await store.open();
    const again = store.open();
    expect(store.isPending()).toBe(false);
    expect(store.playlists()).toHaveLength(1);
    await again;
    expect(store.playlists()).toHaveLength(2);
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

  it('la relecture silencieuse met à jour la fiche et sa ligne dans la liste, sans toucher au reste', async () => {
    const store = create({ find: vi.fn(async () => adminPlaylistDetail({ playlist: adminPlaylist({ id: 1, problem: true }) })) });
    await store.load();
    await store.show(1);
    api.find.mockResolvedValue(adminPlaylistDetail({ playlist: adminPlaylist({ id: 1, silent: 0, problem: false }) }));
    await store.refresh();

    await store.poll();

    expect(store.selectedDetail()).toMatchObject({ status: 'idle', refreshQueued: true, detail: { playlist: { problem: false } } });
    expect(store.problemCount()).toBe(0);
  });

  it('la relecture silencieuse : un échec est ignoré, une seule à la fois, rien sans fiche ouverte', async () => {
    const store = create();
    await store.poll();
    expect(api.find).not.toHaveBeenCalled();
    await store.show(1);
    let reject!: (reason: Error) => void;
    api.find.mockReturnValueOnce(new Promise<never>((_, no) => (reject = no)));

    const first = store.poll();
    await store.poll();
    expect(api.find).toHaveBeenCalledTimes(2);
    reject(new Error('réseau'));
    await first;

    expect(store.selectedDetail()).toMatchObject({ status: 'idle', error: null, detail: { playlist: { id: 1 } } });
  });

  it('la relecture silencieuse refusée pour de bon (playlist purgée) dit l\'erreur à la place de la fiche', async () => {
    const store = create();
    await store.show(1);
    api.find.mockRejectedValueOnce(new HttpErrorResponse({ status: 404 }));

    await store.poll();

    expect(store.selectedDetail()).toMatchObject({ detail: null, status: 'error', error: { status: 404 } });
  });

  it('la relecture silencieuse arrivée après un changement de playlist est jetée', async () => {
    const store = create();
    await store.show(1);
    let resolve!: (detail: AdminPlaylistDetail) => void;
    api.find.mockReturnValueOnce(new Promise<AdminPlaylistDetail>(yes => (resolve = yes)));
    const late = store.poll();
    await store.show(2);

    resolve(adminPlaylistDetail({ playlist: adminPlaylist({ id: 1, title: 'Trop tard' }) }));
    await late;

    expect(store.details()[1].playlist.title).not.toBe('Trop tard');
  });

  it('lit les playlists supprimées avec la liste ; une lecture qui échoue ne gêne pas la liste', async () => {
    const store = create({ deleted: vi.fn(async () => [adminDeletedPlaylist()]) });
    await store.load();
    expect(store.deleted()).toHaveLength(1);

    TestBed.resetTestingModule();
    const failing = create({ deleted: vi.fn().mockRejectedValue(problem(500, 'internal')) });
    await failing.load();
    expect(failing.isFulfilled()).toBe(true);
    expect(failing.playlists()).toHaveLength(2);
    expect(failing.deleted()).toEqual([]);
  });

  it('efface une playlist supprimée et la retire de la liste', async () => {
    const eraseDeleted = vi.fn(async () => undefined);
    const store = create({ deleted: vi.fn(async () => [adminDeletedPlaylist({ playlistId: 7 }), adminDeletedPlaylist({ playlistId: 8 })]), eraseDeleted });
    await store.load();

    await store.eraseDeleted(7);

    expect(eraseDeleted).toHaveBeenCalledWith(7);
    expect(store.deleted().map(d => d.playlistId)).toEqual([8]);
    expect(store.erasing()).toBeNull();
    expect(store.eraseError()).toBeNull();
  });

  it('un refus d\'effacement se garde ; un 404 retire quand même la ligne, tout autre refus la garde', async () => {
    const eraseDeleted = vi.fn().mockRejectedValueOnce(problem(404, 'playlists.deleted_playlist_not_found')).mockRejectedValueOnce(problem(500, 'internal'));
    const store = create({ deleted: vi.fn(async () => [adminDeletedPlaylist({ playlistId: 7 }), adminDeletedPlaylist({ playlistId: 8 })]), eraseDeleted });
    await store.load();

    await store.eraseDeleted(7);
    expect(store.eraseError()?.code).toBe('playlists.deleted_playlist_not_found');
    expect(store.deleted().map(d => d.playlistId)).toEqual([8]);

    await store.eraseDeleted(8);
    expect(store.eraseError()?.status).toBe(500);
    expect(store.deleted().map(d => d.playlistId)).toEqual([8]);
  });

  it('masquer le titre écrit, puis relit la fiche et la liste', async () => {
    const setTitleMasked = vi.fn(async () => undefined);
    const store = create({ list: vi.fn(async () => [adminPlaylist({ id: 1 })]), setTitleMasked });
    await store.load();
    await store.show(1);
    const find = vi.fn(async () => adminPlaylistDetail({ playlist: adminPlaylist({ id: 1, titleMasked: true }) }));
    Object.assign(api, { find, list: vi.fn(async () => [adminPlaylist({ id: 1, titleMasked: true })]) });

    await store.setTitleMasked(true);

    expect(setTitleMasked).toHaveBeenCalledWith(1, true);
    expect(store.playlists()[0].titleMasked).toBe(true);
    expect(store.selectedDetail()).toMatchObject({ masking: false, maskError: null, detail: { playlist: { titleMasked: true } } });
  });

  it('le masque posé se voit même quand la relecture échoue, sans passer pour un refus', async () => {
    const store = create({ list: vi.fn(async () => [adminPlaylist({ id: 1 })]) });
    await store.load();
    await store.show(1);
    Object.assign(api, { find: vi.fn().mockRejectedValue(problem(503, 'server.error')), list: vi.fn().mockRejectedValue(problem(503, 'server.error')) });

    await store.setTitleMasked(true);

    expect(store.selectedDetail()).toMatchObject({ masking: false, maskError: null, detail: { playlist: { titleMasked: true } } });
    expect(store.playlists()[0].titleMasked).toBe(true);
  });

  it('une relecture partie avant le masque et revenue après ne remet pas l\'ancien titre', async () => {
    const store = create({ list: vi.fn(async () => [adminPlaylist({ id: 1 })]) });
    await store.load();
    await store.show(1);
    let answer!: (detail: AdminPlaylistDetail) => void;
    Object.assign(api, { find: vi.fn(() => new Promise<AdminPlaylistDetail>(resolve => (answer = resolve))) });
    const poll = store.poll();
    Object.assign(api, {
      find: vi.fn(async () => adminPlaylistDetail({ playlist: adminPlaylist({ id: 1, titleMasked: true }) })),
      list: vi.fn(async () => [adminPlaylist({ id: 1, titleMasked: true })]),
    });

    await store.setTitleMasked(true);
    answer(adminPlaylistDetail({ playlist: adminPlaylist({ id: 1 }) }));
    await poll;

    expect(store.selectedDetail()?.detail?.playlist.titleMasked).toBe(true);
    expect(store.playlists()[0].titleMasked).toBe(true);
  });

  it('page ouverte par un lien : masquer ne lit pas la liste ; une première lecture en cours repart, et aboutit', async () => {
    const store = create();
    await store.show(1);
    await store.setTitleMasked(true);
    expect(api.list).not.toHaveBeenCalled();

    const opening = store.open();
    await store.setTitleMasked(false);
    await opening;
    expect(store.isFulfilled()).toBe(true);
    expect(store.playlists()).toHaveLength(2);
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('un refus du masque se garde dans la fiche, rien ne change', async () => {
    const store = create({ list: vi.fn(async () => [adminPlaylist({ id: 1 })]), setTitleMasked: vi.fn().mockRejectedValue(problem(404, 'playlists.challenge_not_found')) });
    await store.load();
    await store.show(1);

    await store.setTitleMasked(true);

    expect(store.selectedDetail()?.maskError?.code).toBe('playlists.challenge_not_found');
    expect(store.playlists()[0].titleMasked).toBe(false);
  });
});

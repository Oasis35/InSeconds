import { TestBed } from '@angular/core/testing';
import { problem } from './testing/fake-catalogue-api';
import { FakeAdminSubstitutionsApi, adminSubstitution, fakeAdminSubstitutionsApi, provideAdminSubstitutionsApiFake, substitutionPage } from './testing/fake-admin-substitutions-api';
import { AdminSubstitutionsStore } from './substitutions.store';

describe('AdminSubstitutionsStore', () => {
  let api: FakeAdminSubstitutionsApi;

  function create(overrides: Partial<FakeAdminSubstitutionsApi> = {}) {
    api = fakeAdminSubstitutionsApi({ list: vi.fn(async () => substitutionPage([adminSubstitution({ id: 1 }), adminSubstitution({ id: 2 })], { total: 65 })), ...overrides });
    TestBed.configureTestingModule({ providers: [AdminSubstitutionsStore, provideAdminSubstitutionsApiFake(api)] });
    return TestBed.inject(AdminSubstitutionsStore);
  }

  it('lit la première page à l\'ouverture', async () => {
    const store = create();

    await store.load();

    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ view: 'toReview', sample: false }), 1, 30);
    expect(store.items().map(i => i.id)).toEqual([1, 2]);
    expect(store.pageCount()).toBe(3);
    expect(store.isFulfilled()).toBe(true);
  });

  it('changer de vue revient à la page 1 et relit', async () => {
    const store = create();
    await store.load();
    await store.setPage(2);

    await store.setView('rejected');

    expect(store.page()).toBe(1);
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ view: 'rejected' }), 1, 30);
  });

  it('l\'échantillon tient en une page et se quitte en effaçant les filtres', async () => {
    const store = create();
    await store.load();

    await store.sample();
    expect(store.filters().sample).toBe(true);
    expect(store.pageCount()).toBe(1);

    await store.clearFilters();
    expect(store.filters().sample).toBe(false);
    expect(store.hasFilters()).toBe(false);
  });

  it('le texte relit après un court délai, une seule fois pour plusieurs frappes', async () => {
    vi.useFakeTimers();
    try {
      const store = create();
      await store.load();
      api.list.mockClear();

      store.setText('d');
      store.setText('daft');
      await vi.advanceTimersByTimeAsync(300);

      expect(api.list).toHaveBeenCalledTimes(1);
      expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ text: 'daft' }), 1, 30);
    } finally {
      vi.useRealTimers();
    }
  });

  it('une décision relit la liste ; un refus de l\'API se garde et la liste est relue quand même', async () => {
    const store = create({ reject: vi.fn().mockRejectedValue(problem(409, 'catalogue.substitution_not_active')) });
    await store.load();
    api.list.mockClear();

    await store.confirm(1);
    expect(api.confirm).toHaveBeenCalledWith(1);
    expect(api.list).toHaveBeenCalledTimes(1);

    await store.reject(2);
    expect(store.actionError()?.code).toBe('catalogue.substitution_not_active');
    expect(store.actingId()).toBeNull();
    expect(api.list).toHaveBeenCalledTimes(2);
  });

  it('décider la dernière ligne de la dernière page ramène à la page d\'avant', async () => {
    const store = create();
    await store.load();
    await store.setPage(3);
    api.list.mockImplementation(async (_filters, page) => (page === 3 ? substitutionPage([], { total: 60 }) : substitutionPage([adminSubstitution({ id: 9 })], { total: 60 })));

    await store.confirm(1);

    expect(store.page()).toBe(2);
    expect(store.items().map(i => i.id)).toEqual([9]);
  });

  it('l\'échantillon remet le texte et « versions proches » à zéro', async () => {
    const store = create();
    await store.setCloseOnly(true);

    await store.sample();

    expect(store.filters()).toEqual({ view: 'toReview', closeOnly: false, text: '', sample: true, playlist: null });
  });

  it('ouvrir une playlist relit sur « Tous » avec son filtre ; l\'en-tête rendu par le serveur se garde', async () => {
    const store = create({ list: vi.fn(async () => substitutionPage([adminSubstitution({ id: 1 })], { playlist: { id: 4, title: 'Mes tubes', announced: 500 } })) });

    await store.openPlaylist(4);

    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ playlist: 4, view: 'all', closeOnly: false, text: '', sample: false }), 1, 30);
    expect(store.playlist()).toEqual({ id: 4, title: 'Mes tubes', announced: 500 });
    expect(store.hasFilters()).toBe(false);
  });

  it('dans une playlist, changer de vue, l\'échantillon et « Effacer les filtres » gardent la playlist ; la retirer revient à « À relire »', async () => {
    const store = create();
    await store.openPlaylist(4);

    await store.setView('rejected');
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ playlist: 4, view: 'rejected' }), 1, 30);
    expect(store.hasFilters()).toBe(true);

    await store.sample();
    expect(api.list).toHaveBeenLastCalledWith(expect.objectContaining({ playlist: 4, view: 'toReview', sample: true }), 1, 30);

    await store.clearFilters();
    expect(store.filters()).toMatchObject({ playlist: 4, view: 'all', sample: false });

    await store.openPlaylist(null);
    expect(store.filters()).toMatchObject({ playlist: null, view: 'toReview' });
    expect(store.playlist()).toBeNull();
  });

  it('une playlist introuvable se garde en erreur avec son code, et on en sort en la retirant', async () => {
    const list = vi.fn()
      .mockRejectedValueOnce(problem(404, 'catalogue.substitution_playlist_not_found'))
      .mockResolvedValue(substitutionPage([adminSubstitution({ id: 1 })]));
    const store = create({ list });

    await store.openPlaylist(99);
    expect(store.error()?.code).toBe('catalogue.substitution_playlist_not_found');

    await store.openPlaylist(null);
    expect(store.error()).toBeNull();
    expect(store.items()).toHaveLength(1);
  });

  it('« Changer » relit la liste et rend null ; un refus de l\'API est rendu pour la fenêtre', async () => {
    const store = create({ replace: vi.fn<(id: number, deezerTrackId: number) => Promise<void>>().mockResolvedValueOnce(undefined).mockRejectedValueOnce(problem(422, 'catalogue.substitution_replacement_unplayable')) });
    await store.load();
    api.list.mockClear();

    expect(await store.replace(1, 777)).toBeNull();
    expect(api.replace).toHaveBeenCalledWith(1, 777);
    expect(api.list).toHaveBeenCalledTimes(1);

    const error = await store.replace(1, 888);
    expect(error?.code).toBe('catalogue.substitution_replacement_unplayable');
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(store.actingId()).toBeNull();
  });

  it('un échec de lecture se garde en erreur', async () => {
    const store = create({ list: vi.fn().mockRejectedValue(problem(500, 'internal')) });

    await store.load();

    expect(store.error()).not.toBeNull();
  });
});

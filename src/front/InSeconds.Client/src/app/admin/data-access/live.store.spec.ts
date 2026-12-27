import { TestBed } from '@angular/core/testing';
import { AdminLiveStore } from './live.store';
import { adminLive, fakeAdminLiveApi, provideAdminLiveApiFake } from './testing/fake-admin-live-api';
import { problem } from './testing/fake-catalogue-api';

describe('AdminLiveStore', () => {
  function create(api = fakeAdminLiveApi()) {
    TestBed.configureTestingModule({ providers: [provideAdminLiveApiFake(api), AdminLiveStore] });
    return { api, store: TestBed.inject(AdminLiveStore) };
  }

  it('un échec de lecture garde l\'erreur, « Réessayer » l\'efface', async () => {
    const { api, store } = create();
    api.read.mockRejectedValueOnce(problem(500, 'internal'));
    await store.load();
    expect(store.error()?.code).toBe('internal');
    await store.load();
    expect([store.error(), store.live()?.aboard]).toEqual([null, ['Léa', 'Tom']]);
  });

  it('la relecture attend la première, et un échec laisse les derniers chiffres sans erreur', async () => {
    const { api, store } = create();
    await store.poll();
    expect(api.read).not.toHaveBeenCalled();
    await store.load();
    api.read.mockRejectedValueOnce(problem(500, 'internal'));
    await store.poll();
    expect([store.error(), store.live()?.aboard]).toEqual([null, ['Léa', 'Tom']]);
    api.read.mockResolvedValueOnce(adminLive({ aboard: [] }));
    await store.poll();
    expect(store.live()?.aboard).toEqual([]);
  });

  it('une seule relecture à la fois', async () => {
    const { api, store } = create();
    await store.load();
    await Promise.all([store.poll(), store.poll()]);
    expect(api.read).toHaveBeenCalledTimes(2);
  });
});

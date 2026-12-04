import { TestBed } from '@angular/core/testing';
import { ForcedTracksStore } from './forced-tracks.store';
import { FAKE_FORCED, FakeForcedTracksApi, fakeForcedTracksApi, provideForcedTracksApiFake } from './testing/fake-forced-tracks-api';

describe('ForcedTracksStore', () => {
  let api: FakeForcedTracksApi;

  function setup(overrides: Partial<FakeForcedTracksApi> = {}) {
    api = fakeForcedTracksApi(overrides);
    TestBed.configureTestingModule({ providers: [ForcedTracksStore, provideForcedTracksApiFake(api)] });
    return TestBed.inject(ForcedTracksStore);
  }

  it('lit l\'état', async () => {
    const store = setup();
    await store.load();
    expect(store.forced()).toEqual(FAKE_FORCED);
  });

  it('un échec de lecture le laisse vide', async () => {
    const store = setup({ get: vi.fn(() => Promise.reject(new Error('réseau'))) });
    await store.load();
    expect(store.forced()).toBeNull();
  });

  it('impose en plus de ceux d\'avant, puis relit', async () => {
    const store = setup({ get: vi.fn(() => Promise.resolve({ ...FAKE_FORCED, trackIds: [7] })) });
    await store.load();

    expect(await store.add([7, 21])).toBe(true);

    expect(api.set).toHaveBeenCalledWith([7, 21]);
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it('retire un morceau, ou tous', async () => {
    const store = setup({ get: vi.fn(() => Promise.resolve({ ...FAKE_FORCED, trackIds: [7, 21] })) });
    await store.load();

    await store.remove(7);
    expect(api.set).toHaveBeenLastCalledWith([21]);

    await store.clear();
    expect(api.set).toHaveBeenLastCalledWith([]);
  });

  it('un refus garde l\'erreur, relit quand même, et rend false', async () => {
    const store = setup({ set: vi.fn(() => Promise.reject(new Error('409'))) });
    await store.load();

    expect(await store.add([7])).toBe(false);

    expect(store.error()).not.toBeNull();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(store.saving()).toBe(false);
    store.clearError();
    expect(store.error()).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { StatsStore } from './stats.store';
import { Stats } from '../domain/stats';
import { FakeStatsApi, fakeStatsApi, provideStatsApiFake, stats } from './testing/fake-stats-api';

describe('StatsStore', () => {
  function setup(api: FakeStatsApi = fakeStatsApi()) {
    TestBed.configureTestingModule({ providers: [provideStatsApiFake(api), StatsStore] });
    return { api, store: TestBed.inject(StatsStore) };
  }

  it('charge la période par défaut, tous modes', async () => {
    const { api, store } = setup();
    await store.reload();
    expect(api.getStats).toHaveBeenCalledWith(30, null);
    expect(store.isFulfilled()).toBe(true);
    expect(store.stats()?.days).toBe(30);
  });

  it('changer de période relit, la même période ne relit pas', async () => {
    const { api, store } = setup();
    await store.selectPeriod(30);
    expect(api.getStats).not.toHaveBeenCalled();
    await store.selectPeriod(7);
    expect(api.getStats).toHaveBeenCalledWith(7, null);
    expect(store.period()).toBe(7);
  });

  it('changer de mode relit la même période, le même mode ne relit pas', async () => {
    const { api, store } = setup();
    await store.selectMode(null);
    expect(api.getStats).not.toHaveBeenCalled();
    await store.selectMode('live');
    expect(api.getStats).toHaveBeenLastCalledWith(30, 'live');
    await store.selectPeriod(7);
    expect(api.getStats).toHaveBeenLastCalledWith(7, 'live');
  });

  it('une réponse plus ancienne, arrivée après, n\'écrit rien', async () => {
    let answerAll!: (s: Stats) => void;
    const { store } = setup(fakeStatsApi({
      getStats: vi.fn((days: number, mode: string | null) => (mode === null ? new Promise<Stats>(done => (answerAll = done)) : Promise.resolve(stats({ days: 7 })))),
    }));
    const all = store.reload();
    await store.selectMode('live');
    answerAll(stats({ days: 90 }));
    await all;
    expect(store.stats()?.days).toBe(7);
  });

  it('un échec retire les chiffres du choix d\'avant', async () => {
    const { store } = setup(fakeStatsApi({ getStats: vi.fn((_: number, mode: string | null) => (mode === null ? Promise.resolve(stats()) : Promise.reject(new Error('x')))) }));
    await store.reload();
    await store.selectMode('live');
    expect(store.stats()).toBeNull();
    expect(store.error()).not.toBeNull();
  });

  it('un échec garde l\'erreur', async () => {
    const { store } = setup(fakeStatsApi({ getStats: vi.fn(() => Promise.reject(new Error('x'))) }));
    await store.reload();
    expect(store.error()).not.toBeNull();
  });
});

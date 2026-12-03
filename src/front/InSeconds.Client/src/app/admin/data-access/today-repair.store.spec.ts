import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { TodayRepairStore } from './today-repair.store';
import { fakeTodayRepairApi, provideTodayRepairApiFake, todayRepair } from './testing/fake-today-repair-api';

describe('TodayRepairStore', () => {
  function setup(api = fakeTodayRepairApi()) {
    TestBed.configureTestingModule({ providers: [TodayRepairStore, provideTodayRepairApiFake(api)] });
    return { api, store: TestBed.inject(TodayRepairStore) };
  }

  it('load : garde l\'état du défi du jour ; une lecture en échec ne laisse aucune réparation', async () => {
    const { api, store } = setup();
    await store.load();
    expect(store.repair()?.hasChallenge).toBe(true);

    api.load.mockRejectedValueOnce(new Error('réseau'));
    await store.load();
    expect(store.repair()).toBeNull();
  });

  it('run : lance l\'action, relit l\'état (jamais de mutation locale) et rend true', async () => {
    const { api, store } = setup();
    api.load.mockResolvedValueOnce(todayRepair({ hasChallenge: false, tracks: [] }));

    const done = await store.run('generate');

    expect(done).toBe(true);
    expect(api.generate).toHaveBeenCalledTimes(1);
    expect(api.load).toHaveBeenCalledTimes(1);
    expect(store.repair()?.hasChallenge).toBe(false);
    expect(store.busy()).toBeNull();
    expect(store.error()).toBeNull();
  });

  it('run replace : passe la position', async () => {
    const { api, store } = setup();
    await store.run('replace', 3);
    expect(api.replaceTrack).toHaveBeenCalledWith(3);
  });

  it('run regenerate : appelle la régénération', async () => {
    const { api, store } = setup();
    await store.run('regenerate');
    expect(api.regenerate).toHaveBeenCalledTimes(1);
  });

  it('run : un refus garde son code, relit quand même l\'état et rend false', async () => {
    const { api, store } = setup();
    api.regenerate.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { code: 'daily.repair_sessions_started', traceId: 't1' } }));

    const done = await store.run('regenerate');

    expect(done).toBe(false);
    expect(store.error()?.code).toBe('daily.repair_sessions_started');
    expect(api.load).toHaveBeenCalledTimes(1);
    expect(store.busy()).toBeNull();
  });

  it('run : une seule action à la fois', async () => {
    const { api, store } = setup();
    let release!: () => void;
    api.generate.mockReturnValueOnce(new Promise<void>(resolve => { release = resolve; }));

    const first = store.run('generate');
    expect(store.busy()).toBe('generate');
    expect(await store.run('regenerate')).toBe(false);
    expect(api.regenerate).not.toHaveBeenCalled();

    release();
    expect(await first).toBe(true);
  });
});

import { TestBed } from '@angular/core/testing';
import { HotSettingsStore } from './hot-settings.store';
import { FAKE_HOT_SETTINGS, fakeHotSettingsApi, provideHotSettingsApiFake } from './testing/fake-hot-settings-api';

describe('HotSettingsStore', () => {
  function create(api = fakeHotSettingsApi()) {
    TestBed.configureTestingModule({ providers: [HotSettingsStore, provideHotSettingsApiFake(api)] });
    return { api, store: TestBed.inject(HotSettingsStore) };
  }

  it('lit la liste', async () => {
    const { store } = create();

    await store.load();

    expect(store.settings()).toEqual(FAKE_HOT_SETTINGS);
    expect(store.loadFailed()).toBe(false);
  });

  it('une lecture en échec le dit, sans liste', async () => {
    const { store } = create(fakeHotSettingsApi({ list: vi.fn(() => Promise.reject(new Error('boom'))) }));

    await store.load();

    expect(store.settings()).toBeNull();
    expect(store.loadFailed()).toBe(true);
  });

  it('enregistrer relit la liste (aucune mutation locale) et rend null', async () => {
    const { api, store } = create();
    await store.load();

    const error = await store.save('Daily:RetryScorePercent', 40);

    expect(error).toBeNull();
    expect(api.update).toHaveBeenCalledWith('Daily:RetryScorePercent', 40);
    expect(api.list).toHaveBeenCalledTimes(2);
    expect(store.settings()?.find(s => s.key === 'Daily:RetryScorePercent')?.value).toBe(40);
    expect(store.saving()).toBeNull();
  });

  it('un rechargement raté après un enregistrement garde la liste déjà lue', async () => {
    const api = fakeHotSettingsApi();
    const { store } = create(api);
    await store.load();
    api.list.mockRejectedValueOnce(new Error('boom'));

    await store.save('Daily:RetryScorePercent', 40);

    expect(store.settings()).not.toBeNull();
    expect(store.loadFailed()).toBe(false);
  });

  it('enregistre une liste et un booléen tels quels', async () => {
    const { api, store } = create();
    await store.load();

    await store.save('Daily:HintUnlockDurationsSeconds', [1, 3, 5, 15]);
    await store.save('Catalogue:Contributions:Enabled', true);

    expect(api.update).toHaveBeenNthCalledWith(1, 'Daily:HintUnlockDurationsSeconds', [1, 3, 5, 15]);
    expect(api.update).toHaveBeenNthCalledWith(2, 'Catalogue:Contributions:Enabled', true);
  });

  it('un refus de l\'API rend son erreur et ne relit rien', async () => {
    const refusal = { isApiException: true, status: 400, response: JSON.stringify({ code: 'admin.setting_invalid', traceId: 't1' }) };
    const { api, store } = create(fakeHotSettingsApi({ update: vi.fn(() => Promise.reject(refusal)) }));
    await store.load();

    const error = await store.save('Daily:RetryScorePercent', 40);

    expect(error?.code).toBe('admin.setting_invalid');
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(store.saving()).toBeNull();
  });
});

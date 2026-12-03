import { TestBed } from '@angular/core/testing';
import { GameSettingsStore } from './game-settings.store';
import { FAKE_GAME_SETTINGS, fakeGameSettingsApi, provideGameSettingsApiFake } from './testing/fake-game-settings-api';

describe('GameSettingsStore', () => {
  function create(api = fakeGameSettingsApi()) {
    TestBed.configureTestingModule({ providers: [GameSettingsStore, provideGameSettingsApiFake(api)] });
    return { api, store: TestBed.inject(GameSettingsStore) };
  }

  it('lit la liste', async () => {
    const { store } = create();

    await store.load();

    expect(store.settings()).toEqual(FAKE_GAME_SETTINGS);
    expect(store.loadFailed()).toBe(false);
  });

  it('une lecture en échec le dit, sans liste', async () => {
    const { store } = create(fakeGameSettingsApi({ list: vi.fn(() => Promise.reject(new Error('boom'))) }));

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

  it('un refus de l\'API rend son erreur et ne relit rien', async () => {
    const refusal = { isApiException: true, status: 400, response: JSON.stringify({ code: 'admin.setting_invalid', traceId: 't1' }) };
    const { api, store } = create(fakeGameSettingsApi({ update: vi.fn(() => Promise.reject(refusal)) }));
    await store.load();

    const error = await store.save('Daily:RetryScorePercent', 40);

    expect(error?.code).toBe('admin.setting_invalid');
    expect(api.list).toHaveBeenCalledTimes(1);
    expect(store.saving()).toBeNull();
  });
});

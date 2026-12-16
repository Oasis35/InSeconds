import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminClient, HotSettingResponse } from '../../api/admin/api.generated';
import { HotSettingsApi } from './hot-settings.api';

describe('HotSettingsApi', () => {
  const retry = {
    key: 'Daily:RetryScorePercent', group: 'daily', kind: 'integer', isList: false, value: 70, default: 70, min: 0, max: 100,
    labelKey: 'settings.Daily.RetryScorePercent.label', helpKey: 'settings.Daily.RetryScorePercent.help',
  } as unknown as HotSettingResponse;
  const hints = {
    key: 'Daily:HintUnlockDurationsSeconds', group: 'hints', kind: 'duration', isList: true, value: [1, 3, 5, 10], default: [1, 3, 5, 10],
    min: 0.01, max: 99.99, labelKey: 'a', helpKey: 'b',
  } as unknown as HotSettingResponse;
  const flag = { key: 'Catalogue:Contributions:Enabled', group: 'contributions', kind: 'boolean', isList: false, value: true, default: false, labelKey: 'a', helpKey: 'b' } as unknown as HotSettingResponse;
  const client = {
    getAdminSettings: vi.fn(() => of({ settings: [retry, hints, flag] })),
    updateAdminSetting: vi.fn((_key: string, body: { value: unknown }) => of({ ...retry, value: body.value } as HotSettingResponse)),
  };
  let api: HotSettingsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [HotSettingsApi, { provide: AdminClient, useValue: client }] });
    api = TestBed.inject(HotSettingsApi);
  });

  it('lit les réglages avec leur genre, leur défaut et leurs bornes (absentes : null)', async () => {
    const [first, second, third] = await api.list();

    expect(first).toEqual({
      key: 'Daily:RetryScorePercent', group: 'daily', kind: 'integer', isList: false, value: 70, default: 70, min: 0, max: 100,
      labelKey: 'settings.Daily.RetryScorePercent.label', helpKey: 'settings.Daily.RetryScorePercent.help',
    });
    expect(second).toMatchObject({ isList: true, kind: 'duration', value: [1, 3, 5, 10], min: 0.01, max: 99.99 });
    expect(third).toMatchObject({ kind: 'boolean', value: true, default: false, min: null, max: null });
  });

  it('un genre inconnu se règle comme un nombre', async () => {
    client.getAdminSettings.mockReturnValueOnce(of({ settings: [{ ...retry, kind: 'bizarre' } as HotSettingResponse] }));

    expect((await api.list())[0].kind).toBe('decimal');
  });

  it('enregistre par la clé complète et rend le réglage tel qu\'il s\'applique', async () => {
    const updated = await api.update('Daily:RetryScorePercent', 40);

    expect(updated.value).toBe(40);
    expect(client.updateAdminSetting).toHaveBeenCalledWith('Daily:RetryScorePercent', { value: 40 });
  });
});

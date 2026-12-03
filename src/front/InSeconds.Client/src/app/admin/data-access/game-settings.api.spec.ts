import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { GameSettingsApi } from './game-settings.api';

describe('GameSettingsApi', () => {
  const retry = { key: 'Daily:RetryScorePercent', value: 70, default: 70, min: 0, max: 100 };
  const client = {
    getAdminGameSettings: vi.fn(() => of({ settings: [retry] })),
    updateAdminGameSetting: vi.fn((_key: string, body: { value: number }) => of({ ...retry, value: body.value })),
  };
  let api: GameSettingsApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [GameSettingsApi, { provide: DailyClient, useValue: client }] });
    api = TestBed.inject(GameSettingsApi);
  });

  it('lit les réglages avec leur défaut et leurs bornes', async () => {
    expect(await api.list()).toEqual([retry]);
  });

  it('enregistre par le nom court du réglage et rend le réglage tel qu\'il s\'applique', async () => {
    expect(await api.update('Daily:RetryScorePercent', 40)).toEqual({ ...retry, value: 40 });
    expect(client.updateAdminGameSetting).toHaveBeenCalledWith('RetryScorePercent', { value: 40 });
  });
});

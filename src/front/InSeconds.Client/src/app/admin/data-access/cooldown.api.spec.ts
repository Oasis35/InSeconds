import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AdminClient } from '../../api/admin/api.generated';
import { DailyClient } from '../../api/daily/api.generated';
import { CooldownApi } from './cooldown.api';

describe('CooldownApi', () => {
  let percent = 75;
  const client = {
    getAdminDailySettings: vi.fn(() => of({ trackCooldownPoolPercent: percent, trackCooldownDays: percent === 75 ? 120 : 80, playableTrackCount: 800 })),
  };
  const settings = {
    updateAdminSetting: vi.fn((_key: string, body: { value: unknown }) => {
      percent = body.value as number;
      return of({});
    }),
  };
  let api: CooldownApi;

  beforeEach(() => {
    percent = 75;
    TestBed.configureTestingModule({
      providers: [CooldownApi, { provide: DailyClient, useValue: client }, { provide: AdminClient, useValue: settings }],
    });
    api = TestBed.inject(CooldownApi);
  });

  it('lit le cooldown en vigueur', async () => {
    expect(await api.getCooldown()).toEqual({ poolPercent: 75, days: 120, playableCount: 800 });
  });

  it('enregistre la part du pool par le moteur des réglages, puis relit le cooldown qui en résulte', async () => {
    expect(await api.updateCooldownPercent(50)).toEqual({ poolPercent: 50, days: 80, playableCount: 800 });
    expect(settings.updateAdminSetting).toHaveBeenCalledWith('Daily:TrackCooldownPoolPercent', { value: 50 });
  });
});

import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { CooldownApi } from './cooldown.api';

describe('CooldownApi', () => {
  const client = {
    getAdminDailySettings: vi.fn(() => of({ trackCooldownPoolPercent: 75, trackCooldownDays: 120, playableTrackCount: 800 })),
  };
  let api: CooldownApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [CooldownApi, { provide: DailyClient, useValue: client }] });
    api = TestBed.inject(CooldownApi);
  });

  it('lit le cooldown en vigueur', async () => {
    expect(await api.getCooldown()).toEqual({ poolPercent: 75, days: 120, playableCount: 800 });
  });
});

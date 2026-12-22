import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { StatsApi } from './stats.api';

describe('StatsApi', () => {
  const figures = { playersPerDay: 19.3, regulars: 16, stayed: 3, stayedEligible: 40 };

  function setup(previous: typeof figures | undefined) {
    const client = {
      getStats: vi.fn(() => of({
        days: 30, current: figures, previous,
        weeks: [{ start: '2026-12-15', regulars: 5, others: 3, newcomers: 2 }],
        sources: [{ key: 'search', new: 13, day1Eligible: 12, day1Returned: 2, day7Eligible: 9, day7Returned: 0 }],
      })),
    };
    TestBed.configureTestingModule({ providers: [StatsApi, { provide: DailyClient, useValue: client }] });
    return { client, api: TestBed.inject(StatsApi) };
  }

  it('rend les types du domaine, le jour en texte', async () => {
    const { client, api } = setup(figures);

    expect(await api.getStats(30)).toEqual({
      days: 30, current: figures, previous: figures,
      weeks: [{ start: '2026-12-15', regulars: 5, others: 3, newcomers: 2 }],
      sources: [{ key: 'search', arrived: 13, day1Eligible: 12, day1Returned: 2, day7Eligible: 9, day7Returned: 0 }],
    });
    expect(client.getStats).toHaveBeenCalledWith(30);
  });

  it("sans période d'avant : null", async () => {
    expect((await setup(undefined).api.getStats(90)).previous).toBeNull();
  });
});

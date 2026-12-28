import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { PlayersClient } from '../../api/players/api.generated';
import { StatsApi } from './stats.api';

describe('StatsApi', () => {
  const figures = { playersPerDay: 19.3, regulars: 16, stayed: 3, stayedEligible: 40 };

  function setup(previous: typeof figures | undefined) {
    const client = {
      getAudienceStats: vi.fn(() => of({
        days: 30, current: figures, previous,
        weeks: [{ start: '2026-12-15', regulars: 5, others: 3, newcomers: 2 }],
        sources: [{ key: 'search', new: 13, day1Eligible: 12, day1Returned: 2, day7Eligible: 9, day7Returned: 0 }], everyArrival: true,
      })),
    };
    TestBed.configureTestingModule({ providers: [StatsApi, { provide: PlayersClient, useValue: client }] });
    return { client, api: TestBed.inject(StatsApi) };
  }

  it('rend les types du domaine, le jour en texte', async () => {
    const { client, api } = setup(figures);

    expect(await api.getStats(30, null)).toEqual({
      days: 30, current: figures, previous: figures,
      weeks: [{ start: '2026-12-15', regulars: 5, others: 3, newcomers: 2 }],
      sources: [{ key: 'search', arrived: 13, day1Eligible: 12, day1Returned: 2, day7Eligible: 9, day7Returned: 0 }], everyArrival: true,
    });
    expect(client.getAudienceStats).toHaveBeenCalledWith(30, undefined);

    await api.getStats(7, 'live');
    expect(client.getAudienceStats).toHaveBeenLastCalledWith(7, 'live');
  });

  it("sans période d'avant : null", async () => {
    expect((await setup(undefined).api.getStats(90, null)).previous).toBeNull();
  });
});

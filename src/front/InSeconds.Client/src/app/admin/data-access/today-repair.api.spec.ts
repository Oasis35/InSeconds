import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { TodayRepairApi } from './today-repair.api';

describe('TodayRepairApi', () => {
  function setup(client: Partial<Record<keyof DailyClient, unknown>>) {
    TestBed.configureTestingModule({ providers: [TodayRepairApi, { provide: DailyClient, useValue: client }] });
    return TestBed.inject(TodayRepairApi);
  }

  it('load : jour en texte, blocages en valeurs du domaine', async () => {
    const api = setup({
      getTodayRepair: vi.fn(() => of({
        date: '2026-10-05', hasChallenge: true, startedSessions: 2, pendingSessions: 1, regenerateBlocked: 'sessions_started',
        tracks: [
          { position: 1, artist: 'A', title: 'T', replaceBlocked: 'played' },
          { position: 2, artist: 'B', title: 'U', replaceBlocked: undefined },
        ],
      })),
    });

    expect(await api.load()).toEqual({
      date: '2026-10-05', hasChallenge: true, startedSessions: 2, pendingSessions: 1, regenerateBlocked: true,
      tracks: [
        { position: 1, artist: 'A', title: 'T', replaceBlocked: 'played' },
        { position: 2, artist: 'B', title: 'U', replaceBlocked: null },
      ],
    });
  });

  it('les trois actions appellent leur route', async () => {
    const client = {
      generateTodayChallenge: vi.fn(() => of(undefined)),
      replaceTodayTrack: vi.fn(() => of(undefined)),
      regenerateTodayChallenge: vi.fn(() => of(undefined)),
    };
    const api = setup(client);

    await api.generate();
    await api.replaceTrack(4);
    await api.regenerate();

    expect(client.generateTodayChallenge).toHaveBeenCalledTimes(1);
    expect(client.replaceTodayTrack).toHaveBeenCalledWith(4);
    expect(client.regenerateTodayChallenge).toHaveBeenCalledTimes(1);
  });
});

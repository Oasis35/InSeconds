import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { ForcedTracksApi } from './forced-tracks.api';

describe('ForcedTracksApi', () => {
  const client = {
    getForcedTracks: vi.fn(() => of({ date: new Date('2026-12-05T00:00:00Z'), required: 5, generated: false, trackIds: [7, 21], replacedToday: 1 })),
    setForcedTracks: vi.fn(() => of(void 0)),
  };
  let api: ForcedTracksApi;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [ForcedTracksApi, { provide: DailyClient, useValue: client }] });
    api = TestBed.inject(ForcedTracksApi);
  });

  it('lit les morceaux imposés pour demain', async () => {
    expect(await api.get()).toEqual({ date: '2026-12-05', required: 5, generated: false, trackIds: [7, 21], replacedToday: 1 });
  });

  it('remplace les morceaux imposés', async () => {
    await api.set([7, 30]);
    expect(client.setForcedTracks).toHaveBeenCalledWith({ trackIds: [7, 30] });
  });
});

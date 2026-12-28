import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { LiveClient } from '../../api/live/api.generated';
import { AdminLiveApi } from './live.api';

describe('AdminLiveApi', () => {
  it('convertit la réponse : jours en texte (l\'API les écrit déjà ainsi), les réponses en troisième chiffre', async () => {
    const day = { date: '2026-12-26', trips: 4, players: 2, answers: 18 };
    const tracks = [{ artist: 'A', title: 'T', count: 3, total: 5 }];
    const client = { getAdminLive: vi.fn(() => of({ open: true, aboard: ['Léa'], today: { ...day, date: new Date('2026-12-27T00:00:00Z') }, days: [day], mostMissed: tracks, leastLiked: [] })) };
    TestBed.configureTestingModule({ providers: [AdminLiveApi, { provide: LiveClient, useValue: client }] });

    expect(await TestBed.inject(AdminLiveApi).read()).toEqual({
      open: true, aboard: ['Léa'], mostMissed: tracks, leastLiked: [],
      activity: { today: { day: '2026-12-27', games: 4, players: 2, extra: 18 }, days: [{ day: '2026-12-26', games: 4, players: 2, extra: 18 }] },
    });
  });

  it('convertit le Live d\'un joueur : instants en texte, sans record en null', async () => {
    const live = { trips: 2, record: undefined, activeDays: 1, stopsPerTrip: 5, games: [{ startedAt: new Date('2026-12-26T10:00:00Z'), score: 0, stops: 3 }] };
    const client = { getAdminPlayerLive: vi.fn(() => of(live)) };
    TestBed.configureTestingModule({ providers: [AdminLiveApi, { provide: LiveClient, useValue: client }] });

    expect(await TestBed.inject(AdminLiveApi).forPlayer('p1')).toEqual({
      games: 2, record: null, activeDays: 1, stopsPerGame: 5, recent: [{ startedAt: '2026-12-26T10:00:00.000Z', score: 0, stops: 3 }],
    });
    expect(client.getAdminPlayerLive).toHaveBeenCalledWith('p1');
  });
});

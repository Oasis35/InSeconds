import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminLiveDayResponse, LiveClient } from '../../api/live/api.generated';
import { AdminLive } from '../domain/admin-live';
import { ModeDay } from '../domain/mode-activity';
import { PlayerLive } from '../domain/player-modes';

/** Adaptateur de l'écran Live de l'admin : seule porte vers le client généré du Live pour sa route admin, en lecture seule. */
@Injectable()
export class AdminLiveApi {
  private readonly client = inject(LiveClient);

  async read(): Promise<AdminLive> {
    const live = await firstValueFrom(this.client.getAdminLive());
    return {
      open: live.open,
      aboard: live.aboard,
      activity: { today: toModeDay(live.today), days: live.days.map(toModeDay) },
      mostMissed: live.mostMissed,
      leastLiked: live.leastLiked,
    };
  }

  /** Ce qu'un joueur a fait au Live ; 404 `common.not_found` si le joueur n'existe plus. */
  async forPlayer(playerId: string): Promise<PlayerLive> {
    const live = await firstValueFrom(this.client.getAdminPlayerLive(playerId));
    return {
      games: live.trips,
      record: live.record ?? null,
      activeDays: live.activeDays,
      stopsPerGame: live.stopsPerTrip,
      recent: live.games.map(g => ({ startedAt: toInstant(g.startedAt), score: g.score, stops: g.stops })),
    };
  }
}

function toModeDay(d: AdminLiveDayResponse): ModeDay {
  const date: Date | string = d.date;
  return { day: (typeof date === 'string' ? date : date.toISOString()).slice(0, 10), games: d.trips, players: d.players, extra: d.answers };
}

/** Le client annonce un `Date`, le JSON livre un texte ISO avec fuseau : on le garde tel quel. */
function toInstant(value: Date | string): string {
  return typeof value === 'string' ? value : value.toISOString();
}

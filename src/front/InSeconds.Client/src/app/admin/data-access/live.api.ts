import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminLiveDayResponse, LiveClient } from '../../api/live/api.generated';
import { AdminLive } from '../domain/admin-live';
import { ModeDay } from '../domain/mode-activity';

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
}

function toModeDay(d: AdminLiveDayResponse): ModeDay {
  const date: Date | string = d.date;
  return { day: (typeof date === 'string' ? date : date.toISOString()).slice(0, 10), games: d.trips, players: d.players, extra: d.answers };
}

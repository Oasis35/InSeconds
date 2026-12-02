import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DailyClient, StatsCohortResponse, StatsDayResponse, StatsResponse } from '../../api/daily/api.generated';
import { PlayersClient } from '../../api/players/api.generated';
import { PlayerBreakdown } from '../domain/dashboard';
import { CohortRow, Stats, StatsDay } from '../domain/stats';

/**
 * Adaptateur des pages Audience et Jeu de l'admin : les statistiques de la période (module Daily) et les joueurs connus (module Players).
 * Rend des types du domaine, jours en texte `aaaa-mm-jj`.
 */
@Injectable()
export class StatsApi {
  private readonly client = inject(DailyClient);
  private readonly players = inject(PlayersClient);

  /** Les statistiques des `days` derniers jours (7, 30 ou 90). */
  async getStats(days: number): Promise<Stats> {
    return toStats(await firstValueFrom(this.client.getStats(days)));
  }

  /** Les joueurs non supprimés : invités, comptes, et ceux **vus** depuis 7 et 30 jours (vus, pas forcément venus jouer). */
  async getPlayers(): Promise<PlayerBreakdown> {
    const { breakdown } = await firstValueFrom(this.players.getAudience(undefined));
    return {
      totalGuests: breakdown.totalGuests, totalRegistered: breakdown.totalRegistered,
      activeLast7Days: breakdown.activeLast7Days, activeLast30Days: breakdown.activeLast30Days,
    };
  }
}

function toStats(r: StatsResponse): Stats {
  return {
    days: r.days,
    daily: r.daily.map(toDay),
    medianScore: r.medianScore ?? null,
    activePlayers: r.activePlayers,
    arrivedWhoPlayed: r.arrivedWhoPlayed,
    overall: toCohort(r.overall),
    sources: r.sources.map(toCohort),
    devices: r.devices.map(toCohort),
    answers: {
      total: r.answers.total,
      artistFound: r.answers.artistFound,
      titleFound: r.answers.titleFound,
      byListened: r.answers.byListened.map(b => ({ seconds: b.seconds, count: b.count })),
    },
  };
}

function toCohort(c: StatsCohortResponse): CohortRow {
  return {
    key: c.key, newPlayers: c.new, day1Eligible: c.day1Eligible, day1Returned: c.day1Returned,
    day7Eligible: c.day7Eligible, day7Returned: c.day7Returned,
  };
}

function toDay(d: StatsDayResponse): StatsDay {
  const value: Date | string = d.date;
  return {
    day: (typeof value === 'string' ? value : value.toISOString()).slice(0, 10),
    completed: d.completed, abandoned: d.abandoned, expired: d.expired, players: d.players, firstTimePlayers: d.firstTimePlayers,
    medianScore: d.medianScore ?? null,
  };
}

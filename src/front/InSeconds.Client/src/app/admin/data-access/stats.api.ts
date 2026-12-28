import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PlayersClient, StatsCohortResponse, StatsFiguresResponse, StatsWeekResponse } from '../../api/players/api.generated';
import { AudienceFigures, AudienceSource, AudienceWeek, Stats } from '../domain/stats';

/** Adaptateur de la page Audience de l'admin. Rend des types du domaine, jours en texte `aaaa-mm-jj`. */
@Injectable()
export class StatsApi {
  private readonly client = inject(PlayersClient);

  /** L'audience des `days` derniers jours terminés (7, 30 ou 90), d'un mode ou de tous (`null`). */
  async getStats(days: number, mode: string | null): Promise<Stats> {
    const r = await firstValueFrom(this.client.getAudienceStats(days, mode ?? undefined));
    return {
      days: r.days,
      current: toFigures(r.current),
      previous: r.previous ? toFigures(r.previous) : null,
      weeks: r.weeks.map(toWeek),
      sources: r.sources.map(toSource),
      everyArrival: r.everyArrival,
    };
  }
}

function toFigures(f: StatsFiguresResponse): AudienceFigures {
  return { playersPerDay: f.playersPerDay, regulars: f.regulars, stayed: f.stayed, stayedEligible: f.stayedEligible };
}

function toWeek(w: StatsWeekResponse): AudienceWeek {
  const start: Date | string = w.start;
  return {
    start: (typeof start === 'string' ? start : start.toISOString()).slice(0, 10),
    regulars: w.regulars, others: w.others, newcomers: w.newcomers,
  };
}

function toSource(c: StatsCohortResponse): AudienceSource {
  return {
    key: c.key, arrived: c.new, day1Eligible: c.day1Eligible, day1Returned: c.day1Returned,
    day7Eligible: c.day7Eligible, day7Returned: c.day7Returned,
  };
}

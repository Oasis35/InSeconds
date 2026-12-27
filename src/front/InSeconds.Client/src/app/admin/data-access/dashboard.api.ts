import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DailyActivityResponse, DailyClient, DashboardResponse, DayKpisResponse } from '../../api/daily/api.generated';
import { AdminAudienceResponse, ArrivalResponse, PlayersClient } from '../../api/players/api.generated';
import { ArrivalCount, Dashboard, DayActivity, DayKpis } from '../domain/dashboard';

/**
 * Adaptateur du tableau de bord de l'admin : seule porte d'entrée vers les clients générés. L'activité et les chiffres du jour viennent du jeu du
 * jour (module Daily), l'audience (invités, inscrits, actifs, sources d'arrivée, comptes créés, joueurs du jour tous modes) de Players : on assemble ici. Rend des types du
 * domaine, jours en texte `aaaa-mm-jj`.
 */
@Injectable()
export class DashboardApi {
  private readonly client = inject(DailyClient);
  private readonly players = inject(PlayersClient);

  /** Le tableau de bord ; sans `day`, celui d'aujourd'hui. */
  async getDashboard(day?: string): Promise<Dashboard> {
    const [daily, audience] = await Promise.all([firstValueFrom(this.client.getDashboard(day)), firstValueFrom(this.players.getAudience(day))]);
    return toDashboard(daily, audience);
  }
}

function toDashboard(response: DashboardResponse, audience: AdminAudienceResponse): Dashboard {
  return {
    dayPlayers: { players: audience.dayPlayers.players, modes: audience.dayPlayers.modes.map(m => ({ mode: m.mode, players: m.players })) },
    activity: response.dailyActivity.map(toActivity),
    players: {
      totalGuests: audience.breakdown.totalGuests,
      totalRegistered: audience.breakdown.totalRegistered,
      activeLast7Days: audience.breakdown.activeLast7Days,
      activeLast30Days: audience.breakdown.activeLast30Days,
    },
    availableDays: response.availableDates.map(toDay),
    kpis: response.selectedDayKpis ? toKpis(response.selectedDayKpis, audience) : null,
  };
}

function toActivity(item: DailyActivityResponse): DayActivity {
  return { day: toDay(item.date), playerCount: item.playerCount };
}

function toKpis(kpis: DayKpisResponse, audience: AdminAudienceResponse): DayKpis {
  return {
    day: toDay(kpis.date),
    completedCount: kpis.completedCount,
    abandonedCount: kpis.abandonedCount,
    expiredCount: kpis.expiredCount,
    pendingCount: kpis.pendingCount,
    totalSessions: kpis.totalSessions,
    completionRate: kpis.completionRate,
    medianScore: kpis.medianScore ?? null,
    newPlayersCount: kpis.newPlayersCount,
    accountsCreatedCount: audience.accountsCreatedOnDay,
    firstTimeFinishersCount: kpis.firstTimeFinishersCount,
    arrivals: audience.dayArrivals.map(toArrival),
  };
}

function toArrival(arrival: ArrivalResponse): ArrivalCount {
  return { source: arrival.source, count: arrival.count };
}

/** Le client annonce un `Date`, le JSON livre un jour en texte (`2026-10-05`) : on garde le jour, sans fuseau. */
function toDay(value: Date | string): string {
  return (typeof value === 'string' ? value : value.toISOString()).slice(0, 10);
}

import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminDailySettingsResponse, DailyClient } from '../../api/daily/api.generated';
import { CooldownSettings } from '../domain/cooldown';

function toCooldown(response: AdminDailySettingsResponse): CooldownSettings {
  return { poolPercent: response.trackCooldownPoolPercent, days: response.trackCooldownDays, playableCount: response.playableTrackCount };
}

/**
 * Adaptateur de la lecture du cooldown des morceaux (routes admin du jeu du jour, `api/daily`) : seule porte d'entrée vers le client généré. La part
 * du pool en cooldown se règle dans la page Réglages (`api/admin/settings`), pas ici. Les erreurs sont celles du client (`toAppError` sait les lire).
 */
@Injectable()
export class CooldownApi {
  private readonly client = inject(DailyClient);

  /** Le cooldown des morceaux en vigueur : la part du pool réglée, et les jours qu'elle donne sur le pool d'aujourd'hui. */
  async getCooldown(): Promise<CooldownSettings> {
    return toCooldown(await firstValueFrom(this.client.getAdminDailySettings()));
  }
}

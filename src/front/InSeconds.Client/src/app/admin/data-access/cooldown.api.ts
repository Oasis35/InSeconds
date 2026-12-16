import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminClient, JsonElement } from '../../api/admin/api.generated';
import { AdminDailySettingsResponse, DailyClient } from '../../api/daily/api.generated';
import { CooldownSettings } from '../domain/cooldown';

/** La clé du réglage (chemin de configuration complet), route de l'écran Réglages. */
const COOLDOWN_KEY = 'Daily:TrackCooldownPoolPercent';

function toCooldown(response: AdminDailySettingsResponse): CooldownSettings {
  return { poolPercent: response.trackCooldownPoolPercent, days: response.trackCooldownDays, playableCount: response.playableTrackCount };
}

/**
 * Adaptateur du réglage du cooldown des morceaux : le cooldown calculé se lit par les routes admin du jeu du jour (`api/daily`), la part du
 * pool s'écrit par le moteur de l'écran Réglages (`api/admin/settings`, qui garde le pool). Seule porte d'entrée vers les clients générés. Les erreurs sont celles du client (`toAppError` sait les lire).
 */
@Injectable()
export class CooldownApi {
  private readonly client = inject(DailyClient);
  private readonly settings = inject(AdminClient);

  /** Le cooldown des morceaux en vigueur : la part du pool réglée, et les jours qu'elle donne sur le pool d'aujourd'hui. */
  async getCooldown(): Promise<CooldownSettings> {
    return toCooldown(await firstValueFrom(this.client.getAdminDailySettings()));
  }

  /** Enregistre la part du pool en cooldown (le serveur contrôle les bornes et le pool) ; rend le cooldown qui en résulte, relu après l'écriture. */
  async updateCooldownPercent(trackCooldownPoolPercent: number): Promise<CooldownSettings> {
    await firstValueFrom(this.settings.updateAdminSetting(COOLDOWN_KEY, { value: trackCooldownPoolPercent as unknown as JsonElement }));
    return this.getCooldown();
  }
}

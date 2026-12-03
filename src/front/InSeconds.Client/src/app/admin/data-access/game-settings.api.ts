import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DailyClient, GameSettingResponse } from '../../api/daily/api.generated';
import { GameSetting, settingName } from '../domain/game-settings';

function toSetting(response: GameSettingResponse): GameSetting {
  return { key: response.key, value: response.value, default: response.default, min: response.min, max: response.max };
}

/**
 * Adaptateur des réglages du jeu modifiables (routes admin du jeu du jour, `api/daily`) : seule porte d'entrée vers le client généré.
 * Les erreurs sont celles du client (`toAppError` sait les lire).
 */
@Injectable()
export class GameSettingsApi {
  private readonly client = inject(DailyClient);

  /** Les réglages modifiables, avec leur valeur en vigueur. */
  async list(): Promise<GameSetting[]> {
    const response = await firstValueFrom(this.client.getAdminGameSettings());
    return response.settings.map(toSetting);
  }

  /** Enregistre un réglage (le serveur contrôle les bornes et la cohérence avant d'écrire) ; rend le réglage tel qu'il s'applique. */
  async update(key: string, value: number): Promise<GameSetting> {
    return toSetting(await firstValueFrom(this.client.updateAdminGameSetting(settingName(key), { value })));
  }
}

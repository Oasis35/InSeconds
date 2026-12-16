import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AdminClient, HotSettingResponse, JsonElement } from '../../api/admin/api.generated';
import { HotSetting, HotSettingKind, HotSettingValue } from '../domain/hot-settings';

const KINDS: readonly HotSettingKind[] = ['integer', 'decimal', 'boolean', 'duration'];

function toSetting(response: HotSettingResponse): HotSetting {
  return {
    key: response.key,
    group: response.group,
    // Un genre que ce front ne connaît pas se règle comme un nombre : l'API recontrôle de toute façon la valeur.
    kind: KINDS.find(kind => kind === response.kind) ?? 'decimal',
    isList: response.isList,
    // Le client généré type une valeur JSON en objet ouvert ; l'API rend un nombre, un booléen ou un tableau de nombres.
    value: response.value as unknown as HotSettingValue,
    default: response.default as unknown as HotSettingValue,
    min: response.min ?? null,
    max: response.max ?? null,
    labelKey: response.labelKey,
    helpKey: response.helpKey,
  };
}

/**
 * Adaptateur des réglages modifiables à chaud (routes admin `api/admin/settings`, un moteur commun à tous les modules) : seule porte d'entrée
 * vers le client généré. Les erreurs sont celles du client (`toAppError` sait les lire).
 */
@Injectable()
export class HotSettingsApi {
  private readonly client = inject(AdminClient);

  /** Les réglages modifiables, avec leur valeur en vigueur. */
  async list(): Promise<HotSetting[]> {
    const response = await firstValueFrom(this.client.getAdminSettings());
    return response.settings.map(toSetting);
  }

  /** Enregistre un réglage (le serveur contrôle le genre, les bornes et la cohérence avant d'écrire) ; rend le réglage tel qu'il s'applique. */
  async update(key: string, value: HotSettingValue): Promise<HotSetting> {
    return toSetting(await firstValueFrom(this.client.updateAdminSetting(key, { value: value as unknown as JsonElement })));
  }
}

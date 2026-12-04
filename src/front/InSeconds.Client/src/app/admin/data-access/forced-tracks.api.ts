import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { ForcedTracks } from '../domain/forced-tracks';

/**
 * Adaptateur des morceaux imposés au défi de demain (`/api/admin/daily/forced-tracks`) : seule porte d'entrée vers le client généré. Les
 * erreurs sont celles du client (`toAppError` sait les lire).
 */
@Injectable()
export class ForcedTracksApi {
  private readonly client = inject(DailyClient);

  async get(): Promise<ForcedTracks> {
    const response = await firstValueFrom(this.client.getForcedTracks());
    const date = response.date as Date | string;
    return {
      date: (typeof date === 'string' ? date : date.toISOString()).slice(0, 10),
      required: response.required,
      generated: response.generated,
      trackIds: response.trackIds,
      replacedToday: response.replacedToday,
    };
  }

  /** Remplace les morceaux imposés pour demain (liste vide : plus aucun). */
  async set(trackIds: readonly number[]): Promise<void> {
    await firstValueFrom(this.client.setForcedTracks({ trackIds: [...trackIds] }));
  }
}

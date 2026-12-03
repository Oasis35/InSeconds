import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { DailyClient } from '../../api/daily/api.generated';
import { TodayRepair, toReplaceBlock } from '../domain/today-repair';

/**
 * Adaptateur des réparations du défi du jour (`/api/admin/daily/today/*`) : seule porte d'entrée vers le client généré. Les erreurs sont celles
 * du client (`toAppError` sait les lire).
 */
@Injectable()
export class TodayRepairApi {
  private readonly client = inject(DailyClient);

  /** L'état du défi du jour et ce qui peut y être réparé. */
  async load(): Promise<TodayRepair> {
    const response = await firstValueFrom(this.client.getTodayRepair());
    const date = response.date as Date | string;
    return {
      date: (typeof date === 'string' ? date : date.toISOString()).slice(0, 10),
      hasChallenge: response.hasChallenge,
      startedSessions: response.startedSessions,
      pendingSessions: response.pendingSessions,
      regenerateBlocked: !!response.regenerateBlocked,
      tracks: response.tracks.map(t => ({
        position: t.position, artist: t.artist, title: t.title, replaceBlocked: toReplaceBlock(t.replaceBlocked),
      })),
    };
  }

  /** Génère le défi du jour s'il manque. */
  async generate(): Promise<void> {
    await firstValueFrom(this.client.generateTodayChallenge());
  }

  /** Remplace le morceau du défi du jour à cette position. */
  async replaceTrack(position: number): Promise<void> {
    await firstValueFrom(this.client.replaceTodayTrack(position));
  }

  /** Refait tous les morceaux du défi du jour. */
  async regenerate(): Promise<void> {
    await firstValueFrom(this.client.regenerateTodayChallenge());
  }
}

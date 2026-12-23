import { Injectable, inject } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';

export const LIVE_RECORD_KEY = 'inseconds.live.record';

/** Le meilleur trajet, gardé sur cet appareil seulement : le serveur n'en sait rien. */
@Injectable({ providedIn: 'root' })
export class LiveRecord {
  private readonly storage = inject(StoragePort);

  /** `null` sans record, ou si la valeur gardée n'est pas un score. */
  read(): number | null {
    const value = Number(this.storage.get(LIVE_RECORD_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  }

  save(total: number): void {
    this.storage.set(LIVE_RECORD_KEY, String(total));
  }
}

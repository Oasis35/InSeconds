import { Injectable, inject, signal } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';

/** Le joueur a déjà vu où s'activent les notifications (la même clé que l'ancien panneau : qui l'a vu n'est pas réinvité). */
export const INVITE_SEEN_KEY = 'inseconds.notifications-prompt';

/** L'invitation à activer les notifications (le point ambre de la cloche), retenue une fois vue sur cet appareil. */
@Injectable({ providedIn: 'root' })
export class NotificationInvite {
  private readonly storage = inject(StoragePort);
  private readonly _seen = signal(this.storage.get(INVITE_SEEN_KEY) !== null);
  readonly seen = this._seen.asReadonly();

  markSeen(): void {
    this._seen.set(true);
    this.storage.set(INVITE_SEEN_KEY, '1');
  }
}

import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NotificationsClient } from '../../api/notifications/api.generated';
import { NotificationTestResult, PlayerNotifications } from '../domain/registered-player';

/** Qui reçoit des notifications (onglets Joueurs et Audience), l'envoi d'essai et la réinitialisation (fiche d'un joueur). */
@Injectable()
export class AdminNotificationsApi {
  private readonly client = inject(NotificationsClient);

  async subscribers(): Promise<ReadonlyMap<string, PlayerNotifications>> {
    const { subscribers } = await firstValueFrom(this.client.getAdminNotificationSubscribers());
    return new Map(subscribers.map(s => [s.playerId, { devices: s.devices, guest: s.isGuest }]));
  }

  async sendTest(playerId: string): Promise<readonly NotificationTestResult[]> {
    const { results } = await firstValueFrom(this.client.sendAdminTestNotification(playerId));
    return results.map(r => ({ device: r.device ?? '-', outcome: r.outcome as NotificationTestResult['outcome'] }));
  }

  async reset(playerId: string): Promise<void> {
    await firstValueFrom(this.client.resetAdminNotificationSubscriptions(playerId));
  }
}

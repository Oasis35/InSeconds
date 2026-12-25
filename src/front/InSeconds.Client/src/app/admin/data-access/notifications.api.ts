import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NotificationsClient } from '../../api/notifications/api.generated';
import { PlayerNotifications } from '../domain/registered-player';

/** Qui reçoit des notifications (onglets Joueurs et Audience). */
@Injectable()
export class AdminNotificationsApi {
  private readonly client = inject(NotificationsClient);

  async subscribers(): Promise<ReadonlyMap<string, PlayerNotifications>> {
    const { subscribers } = await firstValueFrom(this.client.getAdminNotificationSubscribers());
    return new Map(subscribers.map(s => [s.playerId, { devices: s.devices, types: s.types }]));
  }
}

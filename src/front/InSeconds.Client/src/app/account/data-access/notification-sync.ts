import { Injectable, inject } from '@angular/core';
import { toAppError } from '../../core/errors/app-error';
import { NotificationsApi } from './notifications.api';
import { PushPort } from './push.port';

/**
 * Renvoie au serveur l'abonnement que ce navigateur a déjà : une reconnexion ouvre un nouvel appareil, et la langue a pu changer. Ne
 * demande jamais rien au joueur ; les choix gardés par le serveur ne changent pas.
 */
@Injectable({ providedIn: 'root' })
export class NotificationSync {
  private readonly api = inject(NotificationsApi);
  private readonly push = inject(PushPort);

  async sync(language: string): Promise<void> {
    if (this.push.support() !== 'ready' || this.push.permission() !== 'granted') return;
    const subscription = await this.push.current();
    if (!subscription) return;
    try {
      await this.api.save(subscription, language);
    } catch (error) {
      await toAppError(error);
    }
  }
}

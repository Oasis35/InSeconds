import { Injectable, Injector, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { NOTIFICATIONS_API_BASE_URL, NotificationsClient } from '../../api/notifications/api.generated';
import { environment } from '../../../environments/environment';
import { BrowserSubscription, NotificationSettings } from '../domain/notifications';

/** Adaptateur de l'API du module Notifications. Le client généré n'est créé qu'au premier appel : afficher l'écran d'un joueur sans droit ne demande rien. */
@Injectable({ providedIn: 'root' })
export class NotificationsApi {
  private readonly injector = inject(Injector);
  private created: NotificationsClient | null = null;

  private get client(): NotificationsClient {
    this.created ??= Injector.create({
      parent: this.injector,
      providers: [{ provide: NOTIFICATIONS_API_BASE_URL, useValue: environment.apiUrl }, NotificationsClient],
    }).get(NotificationsClient);
    return this.created;
  }

  async getSettings(): Promise<NotificationSettings> {
    const { publicKey, subscribed } = await firstValueFrom(this.client.getNotificationSettings());
    return { publicKey, subscribed };
  }

  /** Abonne cet appareil ; `enable` : le joueur vient d'activer ; sans ça, le serveur ne crée rien. */
  async save(subscription: BrowserSubscription, language: string, enable = false): Promise<void> {
    await firstValueFrom(this.client.saveNotificationSubscription({ ...subscription, language, enable }));
  }

  async remove(): Promise<void> {
    await firstValueFrom(this.client.deleteNotificationSubscription());
  }

  /** Un compteur seulement : un échec ne se voit pas. */
  async reportPrompt(event: 'shown' | 'accepted' | 'later'): Promise<void> {
    await firstValueFrom(this.client.reportNotificationPrompt({ event })).catch(() => undefined);
  }
}

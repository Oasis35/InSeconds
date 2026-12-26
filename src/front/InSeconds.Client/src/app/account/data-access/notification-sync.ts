import { Injectable, inject } from '@angular/core';
import { toAppError } from '../../core/errors/app-error';
import { SessionStore } from '../../core/session/session.store';
import { StoragePort } from '../../core/storage/storage.port';
import { NOTIFICATIONS_MEMORY_KEY } from './notifications-memory';
import { NotificationsApi } from './notifications.api';
import { NotificationsStore } from './notifications.store';
import { PushPort } from './push.port';

/**
 * À l'ouverture, renvoie au serveur l'abonnement que ce navigateur a déjà : une reconnexion ouvre un nouvel appareil, et la langue a pu
 * changer. Si ce compte les avait activées ici et que l'abonnement s'est perdu (mort, réinitialisé par l'admin, autorisation retirée puis
 * rendue), en reprend un neuf. Ne demande jamais rien au joueur.
 */
@Injectable({ providedIn: 'root' })
export class NotificationSync {
  private readonly api = inject(NotificationsApi);
  private readonly push = inject(PushPort);
  private readonly session = inject(SessionStore);
  private readonly storage = inject(StoragePort);
  private readonly store = inject(NotificationsStore);

  async sync(language: string): Promise<void> {
    if (this.push.support() !== 'ready' || this.push.permission() !== 'granted') return;
    try {
      if (await this.restore(language)) return;
      const subscription = await this.push.current();
      if (subscription) await this.api.save(subscription, language);
    } catch (error) {
      await toAppError(error);
    }
  }

  /** `true` si un abonnement neuf a été pris. */
  private async restore(language: string): Promise<boolean> {
    const player = this.session.player();
    if (!player || this.storage.get(NOTIFICATIONS_MEMORY_KEY) !== player.id) return false;
    const settings = await this.api.getSettings();
    if (settings.subscribed && (await this.push.current(settings.publicKey))) return false;
    // Un abonnement que le service a déclaré mort reste dans le navigateur : sans le quitter, il rendrait le même.
    await this.push.unsubscribe();
    const fresh = await this.push.subscribe(settings.publicKey);
    if (!fresh) return false;
    await this.api.save(fresh, language, true);
    await this.store.load();
    return true;
  }
}

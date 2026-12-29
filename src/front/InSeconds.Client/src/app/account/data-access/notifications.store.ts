import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { LanguageService } from '../../core/i18n/language.service';
import { SessionStore } from '../../core/session/session.store';
import { StoragePort } from '../../core/storage/storage.port';
import { NotificationSettings, PushPermission, PushSupport, notificationStatus } from '../domain/notifications';
import { NOTIFICATIONS_MEMORY_KEY } from './notifications-memory';
import { NotificationsApi } from './notifications.api';
import { PushPort } from './push.port';

interface NotificationsState {
  support: PushSupport;
  permission: PushPermission;
  subscribed: boolean;
  settings: NotificationSettings | null;
  busy: boolean;
  /** La dernière écriture a échoué : `push`, le navigateur a refusé l'abonnement ; `save`, le reste. */
  failed: 'push' | 'save' | null;
}

/** Les notifications de cet appareil, pour la cloche de l'accueil et `NotificationSync`. */
export const NotificationsStore = signalStore(
  // Un seul état pour l'invitation de la cloche, son interrupteur et la reprise d'un abonnement perdu.
  { providedIn: 'root' },
  withState<NotificationsState>({ support: 'none', permission: 'default', subscribed: false, settings: null, busy: false, failed: null }),
  withComputed(({ support, permission, subscribed, settings }) => ({
    status: computed(() => notificationStatus({ support: support(), permission: permission(), subscribed: subscribed(), settings: settings() })),
  })),
  withMethods(store => {
    const api = inject(NotificationsApi);
    const push = inject(PushPort);
    const language = inject(LanguageService);
    const session = inject(SessionStore);
    const storage = inject(StoragePort);

    const remember = () => {
      const player = session.player();
      if (player) storage.set(NOTIFICATIONS_MEMORY_KEY, player.id);
    };

    /** Une lecture partie avant une écriture ne la défait pas en arrivant après. */
    let writes = 0;

    /** Une écriture à la fois ; un échec s'affiche, l'état reste celui d'avant. */
    async function write(action: () => Promise<void>): Promise<void> {
      if (store.busy()) return;
      writes++;
      patchState(store, { busy: true, failed: null });
      try {
        await action();
      } catch (error) {
        await toAppError(error);
        patchState(store, state => ({ failed: state.failed ?? 'save' }));
      } finally {
        patchState(store, { busy: false, permission: push.permission() });
      }
    }

    return {
      async load(): Promise<void> {
        const support = push.support();
        if (support === 'none') return;
        const before = writes;
        try {
          const settings = await api.getSettings();
          // Sur un iPhone pas encore installé, le navigateur n'a rien à lire et lèverait une erreur.
          const subscription = support === 'ready' ? await push.current(settings.publicKey) : null;
          if (before !== writes) return;
          patchState(store, { support, settings, permission: push.permission(), subscribed: subscription !== null && settings.subscribed });
          // Aussi pour qui les avait activées avant que l'appareil ne le retienne.
          if (store.status() === 'on') remember();
        } catch (error) {
          await toAppError(error);
        }
      },
      /** L'échec d'avant n'a plus rien à dire quand la bulle se rouvre. */
      forgetFailure(): void {
        patchState(store, { failed: null });
      },
      /** Demande l'autorisation si besoin, puis abonne ce navigateur. */
      enable(): Promise<void> {
        return write(async () => {
          const settings = store.settings();
          if (!settings || store.support() !== 'ready') return;
          const subscription = await push.subscribe(settings.publicKey).catch((error: unknown) => {
            patchState(store, { failed: 'push' });
            throw error;
          });
          if (!subscription) return;
          await api.save(subscription, language.current(), true);
          remember();
          patchState(store, { subscribed: true, settings: { ...settings, subscribed: true } });
        });
      },
      /** Le serveur oublie cet appareil, puis le navigateur se désabonne ; un échec du navigateur est sans effet, sans ligne il ne reçoit rien. */
      disable(): Promise<void> {
        return write(async () => {
          await api.remove();
          storage.remove(NOTIFICATIONS_MEMORY_KEY);
          patchState(store, state => ({ subscribed: false, settings: state.settings && { ...state.settings, subscribed: false } }));
          await push.unsubscribe().catch(() => undefined);
        });
      },
    };
  }),
  withHooks({
    onInit(store) {
      const push = inject(PushPort);
      // Un joueur qui débloque les notifications revient sur l'appli restée ouverte : sans relecture, elle dirait encore « Bloquées ».
      // Rien tant que rien n'est chargé (cloche jamais chargée), ni pendant une écriture, qui relit elle-même l'autorisation à la fin.
      push.watchPermission(() => {
        if (store.settings() && !store.busy() && push.permission() !== store.permission()) void store.load();
      });
    },
  }),
);

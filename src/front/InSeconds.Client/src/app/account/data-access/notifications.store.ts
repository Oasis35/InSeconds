import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withHooks, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { LanguageService } from '../../core/i18n/language.service';
import { NotificationSettings, PushPermission, PushSupport, notificationStatus } from '../domain/notifications';
import { NotificationsApi } from './notifications.api';
import { PushPort } from './push.port';

interface NotificationsState {
  support: PushSupport;
  permission: PushPermission;
  subscribed: boolean;
  settings: NotificationSettings | null;
  busy: boolean;
  failed: boolean;
}

/** Les notifications de cet appareil, pour le bouton de l'accueil, le panneau et le bloc du profil. */
export const NotificationsStore = signalStore(
  // Un seul état pour le bouton, le panneau et le profil : ce que l'un active se voit sur les autres.
  { providedIn: 'root' },
  withState<NotificationsState>({ support: 'none', permission: 'default', subscribed: false, settings: null, busy: false, failed: false }),
  withComputed(({ support, permission, subscribed, settings }) => ({
    status: computed(() => notificationStatus({ support: support(), permission: permission(), subscribed: subscribed(), settings: settings() })),
  })),
  withMethods(store => {
    const api = inject(NotificationsApi);
    const push = inject(PushPort);
    const language = inject(LanguageService);

    /** Une écriture à la fois ; un échec s'affiche, l'état reste celui d'avant. */
    async function write(action: () => Promise<void>): Promise<void> {
      if (store.busy()) return;
      patchState(store, { busy: true, failed: false });
      try {
        await action();
      } catch (error) {
        await toAppError(error);
        patchState(store, { failed: true });
      } finally {
        patchState(store, { busy: false, permission: push.permission() });
      }
    }

    return {
      async load(): Promise<void> {
        const support = push.support();
        if (support === 'none') return;
        try {
          const settings = await api.getSettings();
          // Sur un iPhone pas encore installé, le navigateur n'a rien à lire et lèverait une erreur.
          const subscription = support === 'ready' ? await push.current(settings.publicKey) : null;
          patchState(store, { support, settings, permission: push.permission(), subscribed: subscription !== null && settings.subscribed });
        } catch (error) {
          await toAppError(error);
        }
      },
      /** Demande l'autorisation si besoin, puis abonne ce navigateur. */
      enable(): Promise<void> {
        return write(async () => {
          const settings = store.settings();
          if (!settings || store.support() !== 'ready') return;
          const subscription = await push.subscribe(settings.publicKey);
          if (!subscription) return;
          await api.save(subscription, language.current(), true);
          patchState(store, { subscribed: true, settings: { ...settings, subscribed: true } });
        });
      },
      /** Le serveur oublie cet appareil, puis le navigateur se désabonne ; un échec du navigateur est sans effet, sans ligne il ne reçoit rien. */
      disable(): Promise<void> {
        return write(async () => {
          await api.remove();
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
      // Rien tant que rien n'est chargé (non testeur), ni pendant une écriture, qui relit elle-même l'autorisation à la fin.
      push.watchPermission(() => {
        if (store.settings() && !store.busy() && push.permission() !== store.permission()) void store.load();
      });
    },
  }),
);

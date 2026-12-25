import { computed, inject } from '@angular/core';
import { patchState, signalStore, withComputed, withMethods, withState } from '@ngrx/signals';
import { toAppError } from '../../core/errors/app-error';
import { LanguageService } from '../../core/i18n/language.service';
import { BrowserSubscription, NotificationSettings, PushPermission, PushSupport, enabledTypes, notificationStatus } from '../domain/notifications';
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
    types: computed(() => settings()?.types ?? []),
    activeTypes: computed(() => {
      const current = settings();
      return current && subscribed() && permission() === 'granted' ? enabledTypes(current) : [];
    }),
  })),
  withMethods(store => {
    const api = inject(NotificationsApi);
    const push = inject(PushPort);
    const language = inject(LanguageService);

    async function apply(subscription: BrowserSubscription, disabledTypes: readonly string[]): Promise<void> {
      await api.save(subscription, language.current(), disabledTypes);
      patchState(store, state => ({ subscribed: true, settings: state.settings && { ...state.settings, disabledTypes } }));
    }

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

    /** Demande l'autorisation si besoin, puis abonne avec les sortes voulues. */
    const subscribeWith = (disabledTypes: readonly string[]) =>
      write(async () => {
        const settings = store.settings();
        if (!settings || store.support() !== 'ready') return;
        const subscription = await push.subscribe(settings.publicKey);
        if (subscription) await apply(subscription, disabledTypes);
      });

    return {
      async load(): Promise<void> {
        const support = push.support();
        if (support === 'none') return;
        try {
          const settings = await api.getSettings();
          // Sur un iPhone pas encore installé, le navigateur n'a rien à lire et lèverait une erreur.
          const subscription = support === 'ready' ? await push.current(settings.publicKey) : null;
          patchState(store, { support, settings, permission: push.permission(), subscribed: subscription !== null && settings.disabledTypes !== null });
        } catch (error) {
          await toAppError(error);
        }
      },
      /** Le bouton « Notifications » : tout activer. */
      enable(): Promise<void> {
        return subscribeWith([]);
      },
      /** Un interrupteur du profil. */
      setType(type: string, on: boolean): Promise<void> {
        const active = store.activeTypes();
        const wanted = on ? [...active, type] : active.filter(other => other !== type);
        return subscribeWith(store.types().filter(other => !wanted.includes(other)));
      },
    };
  }),
);

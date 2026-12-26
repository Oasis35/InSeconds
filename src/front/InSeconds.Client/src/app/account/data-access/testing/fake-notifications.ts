import { Provider } from '@angular/core';
import { BrowserSubscription, NotificationSettings, PushPermission, PushSupport } from '../../domain/notifications';
import { NotificationsApi } from '../notifications.api';
import { PushPort } from '../push.port';

export const browserSubscription: BrowserSubscription = { endpoint: 'https://fcm.googleapis.com/x', p256dh: 'p', auth: 'a' };

/** Un faux navigateur et un faux serveur des notifications, pour les tests du magasin et des composants. */
export function fakeNotifications(options: {
  support?: PushSupport;
  permission?: PushPermission;
  subscription?: BrowserSubscription | null;
  /** Le serveur connaît cet appareil (par défaut : quand le navigateur est abonné). */
  known?: boolean;
  accepts?: boolean;
} = {}) {
  let permission = options.permission ?? 'default';
  let subscription = options.subscription ?? null;
  const settings: NotificationSettings = { publicKey: 'cle', subscribed: options.known ?? !!options.subscription };
  let watcher: () => void = () => undefined;
  const push = {
    watchPermission: vi.fn((onChange: () => void) => {
      watcher = onChange;
    }),
    support: vi.fn(() => options.support ?? 'ready'),
    permission: vi.fn(() => permission),
    current: vi.fn(() => Promise.resolve(subscription)),
    subscribe: vi.fn(() => {
      permission = options.accepts === false ? 'denied' : 'granted';
      subscription = options.accepts === false ? null : browserSubscription;
      return Promise.resolve(subscription);
    }),
    unsubscribe: vi.fn(() => Promise.resolve()),
  };
  const api = { getSettings: vi.fn(() => Promise.resolve(settings)), save: vi.fn(() => Promise.resolve()), remove: vi.fn(() => Promise.resolve()), reportPrompt: vi.fn(() => Promise.resolve()) };
  const providers: Provider[] = [
    { provide: PushPort, useValue: push },
    { provide: NotificationsApi, useValue: api },
  ];
  /** Le joueur change l'autorisation dans ses réglages, puis revient sur la page. */
  const changePermission = (next: PushPermission) => {
    permission = next;
    watcher();
  };
  return { push, api, providers, changePermission };
}

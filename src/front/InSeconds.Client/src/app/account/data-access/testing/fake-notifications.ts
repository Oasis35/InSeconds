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
  disabledTypes?: readonly string[] | null;
  accepts?: boolean;
} = {}) {
  let permission = options.permission ?? 'default';
  let subscription = options.subscription ?? null;
  const settings: NotificationSettings = { publicKey: 'cle', types: ['daily.reminder', 'daily.streak'], disabledTypes: options.disabledTypes ?? null };
  const push = {
    support: vi.fn(() => options.support ?? 'ready'),
    permission: vi.fn(() => permission),
    current: vi.fn(async () => subscription),
    subscribe: vi.fn(async () => {
      permission = options.accepts === false ? 'denied' : 'granted';
      subscription = options.accepts === false ? null : browserSubscription;
      return subscription;
    }),
    unsubscribe: vi.fn(async () => undefined),
  };
  const api = { getSettings: vi.fn(async () => settings), save: vi.fn(async () => undefined), reportPrompt: vi.fn(async () => undefined) };
  const providers: Provider[] = [
    { provide: PushPort, useValue: push },
    { provide: NotificationsApi, useValue: api },
  ];
  return { push, api, providers };
}

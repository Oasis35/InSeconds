/** Ce que le navigateur permet : recevoir tout de suite, seulement après avoir installé l'appli (iPhone), ou pas du tout. */
export type PushSupport = 'ready' | 'needs-install' | 'none';

export type PushPermission = 'default' | 'granted' | 'denied';

/** L'abonnement que le navigateur a reçu de son service de notifications. */
export interface BrowserSubscription {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/** Ce que le serveur dit des notifications pour cet appareil. */
export interface NotificationSettings {
  readonly publicKey: string;
  /** Le serveur a un abonnement pour cet appareil. */
  readonly subscribed: boolean;
}

/** Ce que la cloche montre : rien, l'interrupteur (éteint, allumé, ou qui mène à l'installation) ou « Notifications bloquées ». */
export type NotificationStatus = 'unavailable' | 'needs-install' | 'off' | 'on' | 'blocked';

export function notificationStatus(state: {
  readonly support: PushSupport;
  readonly permission: PushPermission;
  readonly subscribed: boolean;
  readonly settings: NotificationSettings | null;
}): NotificationStatus {
  const { support, permission, subscribed, settings } = state;
  if (support === 'none' || settings === null) return 'unavailable';
  if (support === 'needs-install') return 'needs-install';
  if (permission === 'denied') return 'blocked';
  return permission === 'granted' && subscribed ? 'on' : 'off';
}

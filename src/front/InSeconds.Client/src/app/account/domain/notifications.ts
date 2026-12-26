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
  /** Les sortes proposées (`daily.reminder`…). */
  readonly types: readonly string[];
  /** Les sortes coupées sur cet appareil ; `null` : le serveur ne le connaît pas. */
  readonly disabledTypes: readonly string[] | null;
}

/** Ce que l'écran montre : rien, le bouton, « Activées » ou « Bloquées ». */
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
  return permission === 'granted' && subscribed && enabledTypes(settings).length > 0 ? 'on' : 'off';
}

/** Les sortes actives sur cet appareil ; aucune s'il n'est pas abonné. */
export function enabledTypes(settings: NotificationSettings): readonly string[] {
  const disabled = settings.disabledTypes;
  return disabled === null ? [] : settings.types.filter(type => !disabled.includes(type));
}

/** La clé de libellé d'une sorte : `daily.reminder` donne `account.notifications.types.daily_reminder`. */
export function typeLabelKey(type: string): string {
  return `account.notifications.types.${type.replace('.', '_')}`;
}

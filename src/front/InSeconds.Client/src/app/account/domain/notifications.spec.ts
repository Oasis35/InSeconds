import { NotificationSettings, enabledTypes, notificationStatus, typeLabelKey } from './notifications';

const settings = (disabledTypes: readonly string[] | null): NotificationSettings => ({ publicKey: 'k', types: ['daily.reminder', 'daily.streak'], disabledTypes });

describe('notifications (domaine)', () => {
  const ready = { support: 'ready' as const, permission: 'granted' as const, subscribed: true, settings: settings([]) };

  it('dit « on » à un appareil abonné, autorisé, avec une sorte active', () => {
    expect(notificationStatus(ready)).toBe('on');
  });

  it.each([
    [{ support: 'none' as const }, 'unavailable'],
    [{ settings: null }, 'unavailable'],
    [{ support: 'needs-install' as const }, 'needs-install'],
    [{ permission: 'denied' as const }, 'blocked'],
    [{ permission: 'default' as const }, 'off'],
    [{ subscribed: false }, 'off'],
    [{ settings: settings(null) }, 'off'],
    [{ settings: settings(['daily.reminder', 'daily.streak']) }, 'off'],
  ])('%o donne %s', (change, expected) => {
    expect(notificationStatus({ ...ready, ...change })).toBe(expected);
  });

  it('ne compte aucune sorte active sans abonnement', () => {
    expect(enabledTypes(settings(null))).toEqual([]);
    expect(enabledTypes(settings(['daily.streak']))).toEqual(['daily.reminder']);
  });

  it('traduit une clé de sorte en clé de libellé', () => {
    expect(typeLabelKey('daily.reminder')).toBe('account.notifications.types.daily_reminder');
  });
});

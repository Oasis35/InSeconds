import { notificationStatus } from './notifications';

describe('notifications (domaine)', () => {
  const ready = { support: 'ready' as const, permission: 'granted' as const, subscribed: true, settings: { publicKey: 'k', subscribed: true } };

  it('dit « on » à un appareil abonné et autorisé', () => {
    expect(notificationStatus(ready)).toBe('on');
  });

  it.each([
    [{ support: 'none' as const }, 'unavailable'],
    [{ settings: null }, 'unavailable'],
    [{ support: 'needs-install' as const }, 'needs-install'],
    [{ permission: 'denied' as const }, 'blocked'],
    [{ permission: 'default' as const }, 'off'],
    [{ subscribed: false }, 'off'],
  ])('%o donne %s', (change, expected) => {
    expect(notificationStatus({ ...ready, ...change })).toBe(expected);
  });
});

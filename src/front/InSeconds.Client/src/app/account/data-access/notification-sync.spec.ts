import { TestBed } from '@angular/core/testing';
import { NotificationSync } from './notification-sync';
import { browserSubscription, fakeNotifications } from './testing/fake-notifications';

describe('NotificationSync', () => {
  function setup(options: Parameters<typeof fakeNotifications>[0]) {
    const fake = fakeNotifications(options);
    TestBed.configureTestingModule({ providers: fake.providers });
    return { service: TestBed.inject(NotificationSync), ...fake };
  }

  it("renvoie l'abonnement du navigateur comme un envoi automatique", async () => {
    const { service, api } = setup({ permission: 'granted', subscription: browserSubscription });

    await service.sync('en');

    expect(api.save).toHaveBeenCalledWith(browserSubscription, 'en', true);
  });

  it.each([
    [{ permission: 'default' as const, subscription: browserSubscription }],
    [{ permission: 'granted' as const, subscription: null }],
    [{ support: 'none' as const, permission: 'granted' as const, subscription: browserSubscription }],
  ])('ne fait rien pour %o', async options => {
    const { service, api } = setup(options);

    await service.sync('fr');

    expect(api.save).not.toHaveBeenCalled();
  });
});

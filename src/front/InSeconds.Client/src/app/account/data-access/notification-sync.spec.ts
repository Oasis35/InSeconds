import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../core/session/session.store';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { NOTIFICATIONS_MEMORY_KEY } from './notifications-memory';
import { NotificationSync } from './notification-sync';
import { browserSubscription, fakeNotifications } from './testing/fake-notifications';

describe('NotificationSync', () => {
  function setup(options: Parameters<typeof fakeNotifications>[0], remembered?: string) {
    const fake = fakeNotifications(options);
    const storage = new MemoryStoragePort();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: StoragePort, useValue: storage }, ...fake.providers] });
    TestBed.inject(SessionStore).signedIn({ id: 'p1', pseudo: 'A', email: null, isGuest: false, isAdmin: false });
    if (remembered) storage.set(NOTIFICATIONS_MEMORY_KEY, remembered);
    return { service: TestBed.inject(NotificationSync), ...fake };
  }

  it("renvoie l'abonnement du navigateur comme un envoi automatique", async () => {
    const { service, api } = setup({ permission: 'granted', subscription: browserSubscription });

    await service.sync('en');

    expect(api.save).toHaveBeenCalledWith(browserSubscription, 'en');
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

  it('reprend un abonnement neuf quand le serveur a perdu celui que ce compte avait activé ici', async () => {
    const { service, api, push } = setup({ permission: 'granted', subscription: browserSubscription, known: false }, 'p1');

    await service.sync('fr');

    expect(push.unsubscribe).toHaveBeenCalled();
    expect(api.save).toHaveBeenCalledWith(browserSubscription, 'fr', true);
  });

  it("ne désabonne pas le navigateur quand le serveur rattache son adresse au nouvel appareil", async () => {
    const { service, push } = setup({ permission: 'granted', subscription: browserSubscription }, 'p1');

    await service.sync('fr');

    expect(push.unsubscribe).not.toHaveBeenCalled();
    expect(push.subscribe).not.toHaveBeenCalled();
  });

  it("ne réinscrit pas un autre compte sur ce navigateur", async () => {
    const { service, api, push } = setup({ permission: 'granted', subscription: browserSubscription, known: false }, 'autre');

    await service.sync('fr');

    expect(push.subscribe).not.toHaveBeenCalled();
    expect(api.save).toHaveBeenCalledWith(browserSubscription, 'fr');
  });
});

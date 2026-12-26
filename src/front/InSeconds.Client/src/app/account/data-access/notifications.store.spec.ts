import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { NotificationsStore } from './notifications.store';
import { browserSubscription, fakeNotifications } from './testing/fake-notifications';

describe('NotificationsStore', () => {
  async function setup(options: Parameters<typeof fakeNotifications>[0] = {}) {
    const fake = fakeNotifications(options);
    TestBed.configureTestingModule({ providers: [provideTranslateService(), NotificationsStore, ...fake.providers] });
    const store = TestBed.inject(NotificationsStore);
    await store.load();
    return { store, ...fake };
  }

  it('ne lit rien quand le navigateur ne sait pas recevoir', async () => {
    const { store, api } = await setup({ support: 'none' });

    expect(api.getSettings).not.toHaveBeenCalled();
    expect(store.status()).toBe('unavailable');
  });

  it('abonne après l’accord du joueur', async () => {
    const { store, api } = await setup();

    await store.enable();

    expect(api.save).toHaveBeenCalledWith(browserSubscription, expect.any(String), true);
    expect(store.status()).toBe('on');
  });

  it('dit « Bloquées » après un refus, sans rien enregistrer', async () => {
    const { store, api } = await setup({ accepts: false });

    await store.enable();

    expect(api.save).not.toHaveBeenCalled();
    expect(store.status()).toBe('blocked');
  });

  it('efface l’abonnement quand on coupe', async () => {
    const { store, api, push } = await setup({ permission: 'granted', subscription: browserSubscription });

    await store.disable();

    expect(api.remove).toHaveBeenCalled();
    expect(push.unsubscribe).toHaveBeenCalled();
    expect(store.status()).toBe('off');
  });

  it('garde l’état d’avant quand l’enregistrement échoue', async () => {
    const { store, api } = await setup();
    api.save.mockRejectedValueOnce(new Error('hors ligne'));

    await store.enable();

    expect(store.failed()).toBe('save');
    expect(store.status()).toBe('off');
  });

  it('quitte « Bloquées » quand le joueur débloque dans ses réglages et revient', async () => {
    const { store, changePermission } = await setup({ permission: 'denied' });
    expect(store.status()).toBe('blocked');

    changePermission('default');

    await vi.waitFor(() => expect(store.status()).toBe('off'));
  });

  it('ne relit rien au retour quand l’autorisation n’a pas changé', async () => {
    const { api, changePermission } = await setup({ permission: 'granted' });

    changePermission('granted');

    expect(api.getSettings).toHaveBeenCalledTimes(1);
  });

  it('dit que c’est le navigateur qui a refusé l’abonnement', async () => {
    const { store, push } = await setup();
    push.subscribe.mockRejectedValueOnce(new Error('push service error'));

    await store.enable();

    expect(store.failed()).toBe('push');
  });
});

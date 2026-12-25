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

  it('active toutes les sortes après l’accord du joueur', async () => {
    const { store, api } = await setup();

    await store.enable();

    expect(api.save).toHaveBeenCalledWith(browserSubscription, expect.any(String), []);
    expect(store.status()).toBe('on');
  });

  it('dit « Bloquées » après un refus, sans rien enregistrer', async () => {
    const { store, api } = await setup({ accepts: false });

    await store.enable();

    expect(api.save).not.toHaveBeenCalled();
    expect(store.status()).toBe('blocked');
  });

  it('coupe une sorte en gardant les autres', async () => {
    const { store, api } = await setup({ permission: 'granted', subscription: browserSubscription, disabledTypes: [] });

    await store.setType('daily.streak', false);

    expect(api.save).toHaveBeenCalledWith(browserSubscription, expect.any(String), ['daily.streak']);
    expect(store.activeTypes()).toEqual(['daily.reminder']);
  });

  it('n’active que la sorte demandée quand l’appareil n’était pas abonné', async () => {
    const { store } = await setup();

    await store.setType('daily.streak', true);

    expect(store.activeTypes()).toEqual(['daily.streak']);
  });

  it('garde l’état d’avant quand l’enregistrement échoue', async () => {
    const { store, api } = await setup();
    api.save.mockRejectedValueOnce(new Error('hors ligne'));

    await store.enable();

    expect(store.failed()).toBe(true);
    expect(store.status()).toBe('off');
  });
});

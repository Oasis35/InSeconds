import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { NotificationsClient } from '../../api/notifications/api.generated';
import { AdminNotificationsApi } from './notifications.api';

describe('AdminNotificationsApi', () => {
  it('range les abonnés par joueur', async () => {
    const client = { getAdminNotificationSubscribers: () => of({ subscribers: [{ playerId: 'a', isGuest: true, devices: ['Chrome · Android'] }] }) };
    TestBed.configureTestingModule({ providers: [AdminNotificationsApi, { provide: NotificationsClient, useValue: client }] });

    const subscribers = await TestBed.inject(AdminNotificationsApi).subscribers();

    expect(subscribers.get('a')).toEqual({ devices: ['Chrome · Android'], guest: true });
  });

  it("rend l'issue d'un essai par appareil, et réinitialise", async () => {
    const client = {
      sendAdminTestNotification: vi.fn(() => of({ results: [{ device: undefined, outcome: 'gone' }] })),
      resetAdminNotificationSubscriptions: vi.fn(() => of(undefined)),
    };
    TestBed.configureTestingModule({ providers: [AdminNotificationsApi, { provide: NotificationsClient, useValue: client }] });
    const api = TestBed.inject(AdminNotificationsApi);

    expect(await api.sendTest('a')).toEqual([{ device: '-', outcome: 'gone' }]);
    await api.reset('a');

    expect(client.resetAdminNotificationSubscriptions).toHaveBeenCalledWith('a');
  });
});

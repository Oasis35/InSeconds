import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { NotificationsClient } from '../../api/notifications/api.generated';
import { AdminNotificationsApi } from './notifications.api';

describe('AdminNotificationsApi', () => {
  it('range les abonnés par joueur', async () => {
    const client = { getAdminNotificationSubscribers: () => of({ subscribers: [{ playerId: 'a', devices: ['Chrome · Android'], types: ['daily.reminder'] }] }) };
    TestBed.configureTestingModule({ providers: [AdminNotificationsApi, { provide: NotificationsClient, useValue: client }] });

    const subscribers = await TestBed.inject(AdminNotificationsApi).subscribers();

    expect(subscribers.get('a')).toEqual({ devices: ['Chrome · Android'], types: ['daily.reminder'] });
  });
});

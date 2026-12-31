import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { NotificationsClient } from '../../api/notifications/api.generated';
import { NotificationRunsApi } from './notification-runs.api';

describe('NotificationRunsApi', () => {
  const name = { fr: 'Matin', en: 'Morning' };
  const client = { getAdminNotificationRuns: vi.fn(), previewNotificationRelaunch: vi.fn(), relaunchNotificationPass: vi.fn() };

  function create() {
    TestBed.configureTestingModule({ providers: [NotificationRunsApi, { provide: NotificationsClient, useValue: client }] });
    return TestBed.inject(NotificationRunsApi);
  }

  it('rend les passages et les exécutions ; sans total tant que l\'exécution n\'a pas réussi', async () => {
    const kinds = [{ name: { fr: 'rappels', en: 'reminders' }, count: 9 }];
    client.getAdminNotificationRuns.mockReturnValue(of({
      passes: [{ key: 'morning', name, kinds: [name], missedAt: undefined }],
      runs: [
        { id: '2', at: '2026-11-04T10:20:00Z', pass: 'morning', passName: name, manual: true, state: 'queued', kinds: [] },
        { id: '1', at: '2026-11-04T08:00:00Z', pass: undefined, passName: undefined, manual: false, state: 'succeeded', sent: 9, removed: 1, failed: 0, kinds },
      ],
      nextRunAt: new Date('2026-11-04T19:00:00Z'),
    }));

    expect(await create().getHistory()).toEqual({
      passes: [{ key: 'morning', name, kinds: [name], missedAt: null }],
      runs: [
        { id: '2', at: '2026-11-04T10:20:00Z', pass: 'morning', name, manual: true, state: 'queued', totals: null },
        { id: '1', at: '2026-11-04T08:00:00Z', pass: null, name: null, manual: false, state: 'succeeded', totals: { sent: 9, removed: 1, failed: 0, kinds } },
      ],
      nextRunAt: '2026-11-04T19:00:00.000Z',
    });
  });

  it('compte puis relance le passage demandé', async () => {
    client.previewNotificationRelaunch.mockReturnValue(of({ toSend: 2, alreadySent: 12 }));
    client.relaunchNotificationPass.mockReturnValue(of(undefined));
    const api = create();

    expect(await api.preview('morning')).toEqual({ toSend: 2, alreadySent: 12 });
    await api.relaunch('morning');

    expect(client.relaunchNotificationPass).toHaveBeenCalledWith('morning');
  });
});

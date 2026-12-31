import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { EVENING, MORNING, notificationRun } from '../../../data-access/testing/fake-notification-runs-api';
import { NotificationRunsComponent } from './notification-runs.component';

describe('NotificationRunsComponent', () => {
  const runs = [
    notificationRun({ id: '3', at: '2026-11-04T10:20:00Z', manual: true, totals: { sent: 3, removed: 0, failed: 0, kinds: [] } }),
    notificationRun({ id: '2' }),
    notificationRun({ id: '1', at: '2026-11-01T19:00:00Z', pass: 'evening', name: EVENING.name, state: 'failed', totals: null }),
  ];

  async function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ imports: [NotificationRunsComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(NotificationRunsComponent);
    fixture.componentRef.setInput('now', new Date('2026-11-04T11:00:00Z'));
    fixture.componentRef.setInput('history', { passes: [MORNING, EVENING], runs, nextRunAt: '2026-11-04T19:00:00Z' });
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const all = (id: string) => Array.from(element.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`));
    return { fixture, all, click: async (target: HTMLElement) => { target.click(); await fixture.whenStable(); } };
  }

  it('montre les 24 dernières heures, puis les 7 jours au clic, et revient', async () => {
    const { all, click } = await render();

    expect(all('notification-run')).toHaveLength(2);
    expect(all('notification-run')[0].textContent).toContain('admin.system.notifications.byHand');
    expect(all('notification-window')[0].textContent).toContain('window24h');
    expect(all('next-notification-run')[0].textContent).toContain('04/11');

    await click(all('notification-window-toggle')[0]);
    expect(all('notification-run')).toHaveLength(3);
    expect(all('notification-run')[2].textContent).toContain('Soir');
    expect(all('notification-run')[2].textContent).toContain('admin.system.notifications.failed');

    await click(all('notification-window-toggle')[0]);
    expect(all('notification-run')).toHaveLength(2);
  });

  it('déplie les totaux d\'un passage, un seul à la fois', async () => {
    const { all, click } = await render();

    await click(all('notification-run')[1]);
    expect(all('notification-run')[1].getAttribute('aria-expanded')).toBe('true');
    expect(all('notification-detail')[0].textContent).toContain('9 rappels');
    expect(all('notification-detail')[0].textContent).toContain('admin.system.notifications.removed.one');

    await click(all('notification-run')[0]);
    expect(all('notification-detail')).toHaveLength(1);
    await click(all('notification-run')[0]);
    expect(all('notification-detail')).toHaveLength(0);
  });

  it('aucun passage, tâche en pause, lecture en échec ; rien tant que ce n\'est pas lu', async () => {
    const { all, fixture } = await render({ history: { passes: [MORNING], runs: [], nextRunAt: null } });
    expect(all('no-notification-run')).toHaveLength(1);
    expect(all('next-notification-run')[0].textContent).toContain('admin.system.notifications.noNext');

    fixture.componentRef.setInput('history', null);
    fixture.componentRef.setInput('failed', true);
    await fixture.whenStable();
    expect(all('notifications-error')).toHaveLength(1);
    expect(all('notification-relaunch')).toHaveLength(0);
  });

  it('« Relancer » le demande à la page', async () => {
    const { all, fixture, click } = await render();
    const relaunch = vi.fn();
    fixture.componentInstance.relaunch.subscribe(relaunch);

    await click(all('notification-relaunch')[0]);

    expect(relaunch).toHaveBeenCalledTimes(1);
  });
});

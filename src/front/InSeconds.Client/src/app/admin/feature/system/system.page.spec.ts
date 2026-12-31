import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { fakePlayersApi, linkedPlayer, providePlayersApiFake } from '../../../account/data-access/testing/fake-players-api';
import { ProfileStore } from '../../../account/data-access/profile.store';
import { SessionLoader } from '../../../account/data-access/session-loader';
import { HealthService } from '../../../core/health/health.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { provideAdminApi } from '../../data-access/admin-api.providers';
import { FRONT_BUILD, SystemStore } from '../../data-access/system.store';
import { fakeJobsApi, provideJobsApiFake } from '../../data-access/testing/fake-jobs-api';
import { FakeNotificationRunsApi, MORNING, fakeNotificationRunsApi, notificationRun, provideNotificationRunsApiFake } from '../../data-access/testing/fake-notification-runs-api';
import { fakeSystemApi, provideSystemApisFake } from '../../data-access/testing/fake-system-apis';
import { NotificationHistory } from '../../domain/notification-runs';
import { SystemPage } from './system.page';

describe('SystemPage', () => {
  async function render(options: { wide?: boolean; notifications?: FakeNotificationRunsApi } = {}) {
    const api = fakePlayersApi({ getMe: vi.fn(async () => ({ ...linkedPlayer, isAdmin: true })) });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideHttpClient(), provideHttpClientTesting(), provideRouter([]), providePlayersApiFake(api), provideAdminApi(),
        provideSystemApisFake(fakeSystemApi()), provideJobsApiFake(fakeJobsApi()), provideNotificationRunsApiFake(options.notifications),
        { provide: FRONT_BUILD, useValue: { deployedAt: '2026-11-04T09:12:00Z', commit: null, branch: null } },
        { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
        SystemStore, ProfileStore,
      ],
    });
    await TestBed.inject(SessionLoader).ensureLoaded();
    await TestBed.inject(SystemStore).load();
    const fixture = TestBed.createComponent(SystemPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { api, fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('montre le panneau technique complet : déploiement ; ni identifiant du navigateur ni déconnexion (ils sont dans le pied de menu)', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="admin-tech-panel"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="deployed-at"]')).not.toBeNull();
    expect(element.querySelector('app-browser-id')).toBeNull();
    expect(Array.from(element.querySelectorAll('button')).some(b => b.textContent?.includes('admin.logout'))).toBe(false);
  });

  it('sonde l\'API à l\'ouverture, pour afficher une latence récente', async () => {
    const check = vi.spyOn(HealthService.prototype, 'check');

    await render();

    expect(check).toHaveBeenCalled();
    check.mockRestore();
  });

  it('« Relancer » ouvre la fenêtre, envoie, puis relit les passages, même après une coupure, jusqu\'à la fin de l\'envoi', async () => {
    const history: NotificationHistory = { passes: [MORNING], runs: [], nextRunAt: null };
    const notifications = fakeNotificationRunsApi({ getHistory: vi.fn(async () => history) });
    const { fixture, element } = await render({ notifications });
    element.querySelector<HTMLElement>('[data-testid="notification-relaunch"]')!.click();
    const send = await vi.waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="relaunch-send"]:not(:disabled)');
      expect(button).not.toBeNull();
      return button!;
    });
    const running = notificationRun({ manual: true, state: 'queued', totals: null });
    const done = notificationRun({ at: new Date().toISOString(), manual: true });
    notifications.getHistory.mockRejectedValueOnce(new Error('coupure')).mockResolvedValueOnce({ ...history, runs: [running] }).mockResolvedValue({ ...history, runs: [done] });

    vi.useFakeTimers({ toFake: ['setTimeout'] });
    try {
      send.click();
      await vi.advanceTimersByTimeAsync(10_000);
    } finally {
      vi.useRealTimers();
    }
    fixture.detectChanges();

    expect(notifications.relaunch).toHaveBeenCalledWith('morning');
    // À l'ouverture, juste après l'envoi (coupure), en cours, puis fini.
    expect(notifications.getHistory).toHaveBeenCalledTimes(4);
    expect(element.querySelector('[data-testid="notification-run"]')?.textContent).toContain('· 9');
  });

  it('PC : « Demain » est dans le rail, pas dans la page', async () => {
    const { element } = await render({ wide: true });

    expect(element.querySelector('[data-testid="tomorrow-readiness"]')).toBeNull();
  });

  it('téléphone : « Demain » est une carte de la page, avec son lien d\'action quand la marge est faible', async () => {
    const { element } = await render({ wide: false });

    expect(element.querySelector('[data-testid="tomorrow-readiness"]')?.getAttribute('data-kind')).toBe('ready');
  });
});

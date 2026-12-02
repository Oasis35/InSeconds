import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { fakePlayersApi, linkedPlayer, providePlayersApiFake } from '../../../account/data-access/testing/fake-players-api';
import { ProfileStore } from '../../../account/data-access/profile.store';
import { SessionLoader } from '../../../account/data-access/session-loader';
import { provideAdminApi } from '../../data-access/admin-api.providers';
import { FRONT_BUILD, SystemStore } from '../../data-access/system.store';
import { fakeJobsApi, provideJobsApiFake } from '../../data-access/testing/fake-jobs-api';
import { fakeSystemApi, provideSystemApisFake } from '../../data-access/testing/fake-system-apis';
import { SystemPage } from './system.page';

describe('SystemPage', () => {
  async function render() {
    const api = fakePlayersApi({ getMe: vi.fn(async () => ({ ...linkedPlayer, isAdmin: true })) });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideHttpClient(), provideHttpClientTesting(), provideRouter([]), providePlayersApiFake(api), provideAdminApi(),
        provideSystemApisFake(fakeSystemApi()), provideJobsApiFake(fakeJobsApi()),
        { provide: FRONT_BUILD, useValue: { deployedAt: '2026-11-04T09:12:00Z', commit: null, branch: null } },
        SystemStore, ProfileStore,
      ],
    });
    await TestBed.inject(SessionLoader).ensureLoaded();
    const fixture = TestBed.createComponent(SystemPage);
    fixture.detectChanges();
    return { api, fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('montre le panneau technique complet : déploiement, identifiant du navigateur, déconnexion', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="admin-tech-panel"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="deployed-at"]')).not.toBeNull();
    expect(element.querySelector('app-browser-id')?.textContent).toContain('admin.system.browser');
    expect(Array.from(element.querySelectorAll('button')).some(b => b.textContent?.includes('admin.logout'))).toBe(true);
  });

  it('la déconnexion appelle l\'API', async () => {
    const { api, fixture, element } = await render();

    Array.from(element.querySelectorAll('button')).find(b => b.textContent?.includes('admin.logout'))!.click();
    await fixture.whenStable();

    expect(api.logout).toHaveBeenCalled();
  });
});

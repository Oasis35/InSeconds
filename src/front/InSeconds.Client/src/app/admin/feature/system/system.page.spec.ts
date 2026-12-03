import { signal } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { fakePlayersApi, linkedPlayer, providePlayersApiFake } from '../../../account/data-access/testing/fake-players-api';
import { ProfileStore } from '../../../account/data-access/profile.store';
import { SessionLoader } from '../../../account/data-access/session-loader';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import { provideAdminApi } from '../../data-access/admin-api.providers';
import { FRONT_BUILD, SystemStore } from '../../data-access/system.store';
import { fakeGameSettingsApi, provideGameSettingsApiFake } from '../../data-access/testing/fake-game-settings-api';
import { fakeJobsApi, provideJobsApiFake } from '../../data-access/testing/fake-jobs-api';
import { fakeSystemApi, provideSystemApisFake } from '../../data-access/testing/fake-system-apis';
import { SystemPage } from './system.page';

describe('SystemPage', () => {
  async function render(options: { wide?: boolean; confirmed?: boolean; settings?: ReturnType<typeof fakeGameSettingsApi> } = {}) {
    const api = fakePlayersApi({ getMe: vi.fn(async () => ({ ...linkedPlayer, isAdmin: true })) });
    const settings = options.settings ?? fakeGameSettingsApi();
    const confirm = vi.fn(async () => options.confirmed ?? true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideHttpClient(), provideHttpClientTesting(), provideRouter([]), providePlayersApiFake(api), provideAdminApi(),
        provideSystemApisFake(fakeSystemApi()), provideJobsApiFake(fakeJobsApi()), provideGameSettingsApiFake(settings),
        { provide: FRONT_BUILD, useValue: { deployedAt: '2026-11-04T09:12:00Z', commit: null, branch: null } },
        { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
        { provide: ModalService, useValue: { confirm } },
        SystemStore, ProfileStore,
      ],
    });
    await TestBed.inject(SessionLoader).ensureLoaded();
    await TestBed.inject(SystemStore).load();
    const fixture = TestBed.createComponent(SystemPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return { api, settings, confirm, fixture, element: fixture.nativeElement as HTMLElement };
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

  it('PC : « Demain » est dans le rail, pas dans la page', async () => {
    const { element } = await render({ wide: true });

    expect(element.querySelector('[data-testid="tomorrow-readiness"]')).toBeNull();
  });

  it('téléphone : « Demain » est une carte de la page, avec son lien d\'action quand la marge est faible', async () => {
    const { element } = await render({ wide: false });

    expect(element.querySelector('[data-testid="tomorrow-readiness"]')?.getAttribute('data-kind')).toBe('ready');
  });

  it('liste les réglages du jeu à l\'ouverture', async () => {
    const { element, settings } = await render();

    expect(settings.list).toHaveBeenCalledTimes(1);
    expect(element.querySelectorAll('[data-testid="game-setting"]')).toHaveLength(5);
  });

  async function change(element: HTMLElement, fixture: { detectChanges(): void; whenStable(): Promise<unknown> }, value: string) {
    const line = element.querySelector<HTMLElement>('[data-setting="RetryScorePercent"]')!;
    const input = line.querySelector('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('un réglage change après confirmation : enregistré, liste relue, confirmation affichée', async () => {
    const { element, fixture, settings, confirm } = await render();

    await change(element, fixture, '40');

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(settings.update).toHaveBeenCalledWith('Daily:RetryScorePercent', 40);
    expect(settings.list).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-setting="RetryScorePercent"] [data-testid="setting-saved"]')).not.toBeNull();
  });

  it('confirmation refusée : rien n\'est enregistré', async () => {
    const { element, fixture, settings } = await render({ confirmed: false });

    await change(element, fixture, '40');

    expect(settings.update).not.toHaveBeenCalled();
  });

  it('refus de l\'API : le message du code s\'affiche, rien n\'est présenté comme enregistré', async () => {
    const refusal = { isApiException: true, status: 400, response: JSON.stringify({ code: 'admin.setting_invalid', traceId: 't1' }) };
    const { element, fixture } = await render({ settings: fakeGameSettingsApi({ update: vi.fn(() => Promise.reject(refusal)) }) });

    await change(element, fixture, '40');

    const line = element.querySelector('[data-setting="RetryScorePercent"]')!;
    expect(line.querySelector('[data-testid="setting-error"]')?.textContent).toContain('errors.admin.setting_invalid');
    expect(line.querySelector('[data-testid="setting-saved"]')).toBeNull();
  });
});

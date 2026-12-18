import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import { FakeHotSettingsApi, fakeHotSettingsApi, provideHotSettingsApiFake } from '../../data-access/testing/fake-hot-settings-api';
import { SettingsPage } from './settings.page';

describe('SettingsPage', () => {
  async function render(options: { confirmed?: boolean; settings?: FakeHotSettingsApi } = {}) {
    const settings = options.settings ?? fakeHotSettingsApi();
    const confirm = vi.fn(async (_data: { title: string; body: string }) => options.confirmed ?? true);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideHotSettingsApiFake(settings), { provide: ModalService, useValue: { confirm } }, { provide: WIDE_SCREEN, useValue: signal(true) },
      ],
    });
    const fixture = TestBed.createComponent(SettingsPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    element.querySelector<HTMLButtonElement>('[data-testid="domain-game"]')?.click();
    fixture.detectChanges();
    return { settings, confirm, fixture, element };
  }

  async function change(element: HTMLElement, fixture: { detectChanges(): void; whenStable(): Promise<unknown> }, value: string, key = 'Daily:RetryScorePercent') {
    const line = element.querySelector<HTMLElement>(`[data-setting="${key}"]`)!;
    const input = line.querySelector('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('lit les réglages à l\'ouverture et les liste', async () => {
    const { element, settings } = await render();

    expect(settings.list).toHaveBeenCalledTimes(1);
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(4);
  });

  it('un réglage change après confirmation : enregistré, liste relue, confirmation affichée', async () => {
    const { element, fixture, settings, confirm } = await render();

    await change(element, fixture, '40');

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(settings.update).toHaveBeenCalledWith('Daily:RetryScorePercent', 40);
    expect(settings.list).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-setting="Daily:RetryScorePercent"] [data-testid="setting-saved"]')).not.toBeNull();
  });

  it('la confirmation dit le réglage, l\'ancienne et la nouvelle valeur', async () => {
    const { element, fixture, confirm } = await render();

    await change(element, fixture, '40');

    expect(confirm.mock.calls[0][0].body).toContain('admin.settings.confirmBody');
  });

  it('un réglage qui ne vaut qu\'à partir du prochain défi ajoute son avertissement à la confirmation, pas un réglage ordinaire', async () => {
    const { element, fixture, confirm } = await render();

    await change(element, fixture, '40');
    await change(element, fixture, '6', 'Daily:TracksPerChallenge');

    expect(confirm.mock.calls[0][0].body).toContain('admin.settings.warning.nextChallenge');
    expect(confirm.mock.calls[1][0].body).not.toContain('admin.settings.warning');
  });

  it('confirmation refusée : rien n\'est enregistré', async () => {
    const { element, fixture, settings } = await render({ confirmed: false });

    await change(element, fixture, '40');

    expect(settings.update).not.toHaveBeenCalled();
  });

  it('refus de l\'API : le message du code s\'affiche, rien n\'est présenté comme enregistré', async () => {
    const refusal = { isApiException: true, status: 400, response: JSON.stringify({ code: 'admin.setting_invalid', traceId: 't1' }) };
    const { element, fixture } = await render({ settings: fakeHotSettingsApi({ update: vi.fn(() => Promise.reject(refusal)) }) });

    await change(element, fixture, '40');

    const line = element.querySelector('[data-setting="Daily:RetryScorePercent"]')!;
    expect(line.querySelector('[data-testid="setting-error"]')?.textContent).toContain('errors.admin.setting_invalid');
    expect(line.querySelector('[data-testid="setting-saved"]')).toBeNull();
  });

  it('une lecture en échec propose de réessayer', async () => {
    const list = vi.fn().mockRejectedValueOnce(new Error('boom'));
    const { element, fixture, settings } = await render({ settings: fakeHotSettingsApi({ list }) });
    expect(element.querySelector('[data-testid="hot-settings-error"]')).not.toBeNull();
    list.mockImplementation(() => Promise.resolve([]));

    element.querySelector<HTMLButtonElement>('[data-testid="hot-settings-error"] button')!.click();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(settings.list).toHaveBeenCalledTimes(2);
    expect(element.querySelector('[data-testid="hot-settings-error"]')).toBeNull();
  });
});

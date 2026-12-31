import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { EVENING, FakeNotificationRunsApi, MORNING, fakeNotificationRunsApi, provideNotificationRunsApiFake } from '../../../data-access/testing/fake-notification-runs-api';
import { RelaunchPassDialog } from './relaunch-pass.dialog';

describe('RelaunchPassDialog', () => {
  const noon = { key: 'noon', name: { fr: 'Midi', en: 'Noon' }, kinds: [{ fr: 'info', en: 'news' }], missedAt: null };

  async function render(api: FakeNotificationRunsApi, selected: string | null = null) {
    const ref = { close: vi.fn(), disableClose: false };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideNotificationRunsApiFake(api), { provide: DialogRef, useValue: ref },
        { provide: DIALOG_DATA, useValue: { passes: [MORNING, noon, EVENING], selected, lang: 'fr' } },
      ],
    });
    const fixture = TestBed.createComponent(RelaunchPassDialog);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const radios = () => Array.from(element.querySelectorAll<HTMLInputElement>('input[type="radio"]'));
    return { fixture, element, ref, close: ref.close, radios, send: element.querySelector<HTMLButtonElement>('[data-testid="relaunch-send"]')! };
  }

  it('un bloc par passage donné par l\'API, le dernier passé choisi ; le nombre suit le choix', async () => {
    const api = fakeNotificationRunsApi({ preview: vi.fn(async pass => (pass === 'noon' ? { toSend: 0, alreadySent: 0 } : { toSend: 2, alreadySent: 12 })) });
    const { fixture, element, radios, send } = await render(api, 'evening');

    expect(Array.from(element.querySelectorAll('[data-testid="relaunch-pass"]')).map(b => b.textContent?.trim())).toEqual(['Matinrappel, gel', 'Midiinfo', 'Soirjalon']);
    expect(radios().map(r => r.checked)).toEqual([false, false, true]);
    expect(element.textContent).toContain('admin.system.notifications.dialog.toSend.other');
    expect(send.disabled).toBe(false);

    radios()[1].click();
    await fixture.whenStable();

    expect(api.preview).toHaveBeenLastCalledWith('noon');
    expect(element.textContent).toContain('admin.system.notifications.dialog.nobody');
    expect(send.disabled).toBe(true);
  });

  it('un nombre arrivé après un autre choix est ignoré', async () => {
    let late: (value: { toSend: number; alreadySent: number }) => void = () => undefined;
    const api = fakeNotificationRunsApi({
      preview: vi.fn(pass => (pass === 'morning' ? new Promise(resolve => (late = resolve)) : Promise.resolve({ toSend: 0, alreadySent: 0 }))),
    });
    const { fixture, radios, send } = await render(api);
    radios()[1].click();
    await fixture.whenStable();

    late({ toSend: 40, alreadySent: 0 });
    await fixture.whenStable();

    expect(send.disabled).toBe(true);
  });

  it('envoie le passage choisi et se ferme', async () => {
    const api = fakeNotificationRunsApi();
    const { fixture, close, send } = await render(api);

    send.click();
    await fixture.whenStable();

    expect(api.relaunch).toHaveBeenCalledWith('morning');
    expect(close).toHaveBeenCalledWith(true);
  });

  it('pendant l\'envoi, ni « Annuler » ni la fermeture ne font croire qu\'il est annulé', async () => {
    const { fixture, element, ref, send } = await render(fakeNotificationRunsApi({ relaunch: vi.fn(() => new Promise<void>(() => undefined)) }));

    send.click();
    await fixture.whenStable();

    expect(ref.disableClose).toBe(true);
    expect(Array.from(element.querySelectorAll<HTMLButtonElement>('[modalActions] button')).every(b => b.disabled)).toBe(true);
  });

  it('un refus s\'affiche, et rien ne se ferme', async () => {
    const api = fakeNotificationRunsApi({ relaunch: vi.fn(() => Promise.reject(new Error('non'))) });
    const { fixture, element, ref, close, send } = await render(api);

    send.click();
    await fixture.whenStable();

    expect(element.querySelector('app-error-message')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
    expect(send.disabled).toBe(false);
    expect(ref.disableClose).toBe(false);
  });
});

import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { browserSubscription, fakeNotifications } from '../../data-access/testing/fake-notifications';
import { InstallFirstDialog } from '../install-first/install-first.dialog';
import { INVITE_SEEN_KEY } from '../../data-access/notification-invite';
import { AccountBellSettings } from './account-bell-settings';
import { BellNotificationsComponent } from './bell-notifications.component';

describe('les notifications dans la cloche', () => {
  afterEach(() => localStorage.clear());

  async function render(options: Parameters<typeof fakeNotifications>[0] = {}) {
    const fake = fakeNotifications(options);
    const close = vi.fn();
    const openSheet = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), ...fake.providers, { provide: DialogRef, useValue: { close } }, { provide: ModalService, useValue: { openSheet } }],
    });
    const settings = TestBed.inject(AccountBellSettings);
    settings.refresh();
    const fixture = TestBed.createComponent(BellNotificationsComponent);
    const settle = async () => { fixture.detectChanges(); await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);
    return { ...fake, settings, settle, el, get, close, openSheet };
  }

  it('rien à régler dans un navigateur qui ne sait pas recevoir', async () => {
    const { settings, get } = await render({ support: 'none' });
    expect(settings.available()).toBe(false);
    expect(get('notifications-switch')).toBeNull();
  });

  it('l\'interrupteur active, puis éteint', async () => {
    const { get, settle, api } = await render();
    expect(get('notifications-switch')!.getAttribute('aria-checked')).toBe('false');

    get('notifications-switch')!.click();
    await settle();
    expect(get('notifications-switch')!.getAttribute('aria-checked')).toBe('true');
    expect(api.save).toHaveBeenCalledTimes(1);
    expect(api.reportPrompt).toHaveBeenLastCalledWith('accepted');

    get('notifications-switch')!.click();
    await settle();
    expect(get('notifications-switch')!.getAttribute('aria-checked')).toBe('false');
    expect(api.remove).toHaveBeenCalledTimes(1);
  });

  it('refusées dans la demande du navigateur : comptées, puis la ligne dit comment débloquer', async () => {
    const { get, settle, api } = await render({ accepts: false });
    get('notifications-switch')!.click();
    await settle();

    expect(api.reportPrompt).toHaveBeenLastCalledWith('later');
    expect(get('notifications-switch')).toBeNull();
    expect(get('notifications-unblock-help')).toBeNull();

    get('notifications-unblock')!.click();
    await settle();
    expect(get('notifications-unblock-help')).not.toBeNull();
  });

  it('un échec se dit et n\'est pas compté comme un refus', async () => {
    const { get, settle, api, el, settings } = await render();
    api.save.mockRejectedValue(new Error('réseau'));
    get('notifications-switch')!.click();
    await settle();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain('account.notifications.failed');
    expect(api.reportPrompt).not.toHaveBeenCalled();

    // La bulle rouverte ne redit pas l'échec d'avant.
    settings.opened();
    await settle();
    expect(el.querySelector('[role="alert"]')).toBeNull();
  });

  it('une première lecture en échec se rattrape à la suivante', async () => {
    const failing = fakeNotifications();
    failing.api.getSettings.mockRejectedValueOnce(new Error('réseau'));
    TestBed.configureTestingModule({ providers: [provideTranslateService(), ...failing.providers] });
    const again = TestBed.inject(AccountBellSettings);
    again.refresh();
    await flushMicrotasks();
    expect(again.available()).toBe(false);

    again.refresh();
    await flushMicrotasks();
    expect(again.available()).toBe(true);
  });

  it('une lecture partie avant l\'activation ne l\'éteint pas en arrivant après', async () => {
    const { settings, settle, api, get } = await render();
    let answer: (value: { publicKey: string; subscribed: boolean }) => void = () => undefined;
    api.getSettings.mockReturnValueOnce(new Promise(resolve => { answer = resolve; }));
    settings.opened();
    get('notifications-switch')!.click();
    await settle();
    answer({ publicKey: 'cle', subscribed: false });
    await settle();

    expect(get('notifications-switch')!.getAttribute('aria-checked')).toBe('true');
  });

  it('iPhone hors écran d\'accueil : les étapes d\'installation remplacent la bulle', async () => {
    const { get, close, openSheet } = await render({ support: 'needs-install' });
    get('notifications-switch')!.click();

    expect(close).toHaveBeenCalledTimes(1);
    expect(openSheet).toHaveBeenCalledWith(InstallFirstDialog);
  });

  it('le point ambre invite un habitué jusqu\'à ce qu\'il ouvre la cloche', async () => {
    const { settings, api } = await render();
    expect(settings.invites(2)).toBe(false);
    expect(settings.invites(3)).toBe(true);

    settings.opened();

    expect(settings.invites(3)).toBe(false);
    settings.opened();
    expect(api.reportPrompt).toHaveBeenCalledExactlyOnceWith('shown');
    expect(localStorage.getItem(INVITE_SEEN_KEY)).toBe('1');
  });

  it('qui avait vu l\'ancien panneau n\'est pas réinvité ; notifications activées, l\'ouverture ne compte rien', async () => {
    localStorage.setItem(INVITE_SEEN_KEY, '{"count":1,"shownOn":"2026-12-26"}');
    const { settings } = await render();
    expect(settings.invites(9)).toBe(false);

    TestBed.resetTestingModule();
    const on = await render({ permission: 'granted', subscription: browserSubscription });
    on.settings.opened();
    expect(on.api.reportPrompt).not.toHaveBeenCalled();
  });
});

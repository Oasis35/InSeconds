import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { browserSubscription, fakeNotifications } from '../../data-access/testing/fake-notifications';
import { linkedPlayer } from '../../data-access/testing/fake-players-api';
import { query, settle } from '../testing/dom';
import { NotificationSettingsComponent } from './notification-settings.component';

describe('NotificationSettingsComponent', () => {
  async function render(options: Parameters<typeof fakeNotifications>[0] = {}) {
    const fake = fakeNotifications(options);
    TestBed.configureTestingModule({ providers: [provideTranslateService(), ...fake.providers, { provide: ModalService, useValue: { openSheet: vi.fn() } }] });
    TestBed.inject(SessionStore).signedIn({ ...linkedPlayer, permissions: ['players.tester'] });
    const fixture = TestBed.createComponent(NotificationSettingsComponent);
    await settle(fixture);
    return { fixture, ...fake };
  }

  it('montre une ligne par sorte, avec son état', async () => {
    const { fixture } = await render({ permission: 'granted', subscription: browserSubscription, disabledTypes: ['daily.streak'] });

    expect(query(fixture, '[data-testid="notification-switch-daily.reminder"]')!.getAttribute('aria-checked')).toBe('true');
    expect(query(fixture, '[data-testid="notification-switch-daily.streak"]')!.getAttribute('aria-checked')).toBe('false');
  });

  it('coupe une sorte au toucher', async () => {
    const { fixture, api } = await render({ permission: 'granted', subscription: browserSubscription, disabledTypes: [] });

    query<HTMLButtonElement>(fixture, '[data-testid="notification-switch-daily.streak"]')!.click();
    await settle(fixture);

    expect(api.save).toHaveBeenCalledWith(browserSubscription, expect.any(String), ['daily.streak']);
  });

  it('dit comment débloquer après un refus', async () => {
    const { fixture } = await render({ permission: 'denied' });

    expect(query(fixture, '[data-testid="profile-notifications-blocked"]')).not.toBeNull();
  });

  it('ne montre rien quand le navigateur ne sait pas recevoir', async () => {
    const { fixture } = await render({ support: 'none' });

    expect(query(fixture, '[data-testid="profile-notifications"]')).toBeNull();
  });
});

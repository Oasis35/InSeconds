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

  it('montre un seul interrupteur, éteint tant que rien n’est activé', async () => {
    const { fixture, api } = await render();
    const toggle = query<HTMLButtonElement>(fixture, '[data-testid="notifications-switch"]')!;
    expect(toggle.getAttribute('aria-checked')).toBe('false');

    toggle.click();
    await settle(fixture);

    expect(api.save).toHaveBeenCalled();
    expect(toggle.getAttribute('aria-checked')).toBe('true');
  });

  it('efface l’abonnement quand on l’éteint', async () => {
    const { fixture, api } = await render({ permission: 'granted', subscription: browserSubscription });

    query<HTMLButtonElement>(fixture, '[data-testid="notifications-switch"]')!.click();
    await settle(fixture);

    expect(api.remove).toHaveBeenCalled();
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

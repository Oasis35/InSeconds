import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { browserSubscription, fakeNotifications } from '../../data-access/testing/fake-notifications';
import { linkedPlayer } from '../../data-access/testing/fake-players-api';
import { query, settle } from '../testing/dom';
import { NotificationButtonComponent } from './notification-button.component';

describe('NotificationButtonComponent', () => {
  async function render(options: Parameters<typeof fakeNotifications>[0] = {}, permissions: string[] = ['players.tester']) {
    const fake = fakeNotifications(options);
    const openSheet = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), ...fake.providers, { provide: ModalService, useValue: { openSheet } }] });
    TestBed.inject(SessionStore).signedIn({ ...linkedPlayer, permissions });
    const fixture = TestBed.createComponent(NotificationButtonComponent);
    await settle(fixture);
    return { fixture, openSheet, ...fake };
  }

  it('ne montre rien sans le droit testeur, et ne demande rien au serveur', async () => {
    const { fixture, api } = await render({}, []);

    expect(fixture.nativeElement.textContent.trim()).toBe('');
    expect(api.getSettings).not.toHaveBeenCalled();
  });

  it('active au toucher, puis dit « Activées »', async () => {
    const { fixture, api } = await render();

    query<HTMLButtonElement>(fixture, '[data-testid="notifications-button"]')!.click();
    await settle(fixture);

    expect(api.save).toHaveBeenCalled();
    expect(query(fixture, '[data-testid="notifications-on"]')).not.toBeNull();
  });

  it('dit « Bloquées » quand le navigateur a refusé', async () => {
    const { fixture } = await render({ permission: 'denied', subscription: browserSubscription });

    expect(query(fixture, '[data-testid="notifications-blocked"]')).not.toBeNull();
  });

  it("montre les étapes d'installation sur iPhone, sans rien demander", async () => {
    const { fixture, openSheet, push } = await render({ support: 'needs-install' });

    query<HTMLButtonElement>(fixture, '[data-testid="notifications-button"]')!.click();

    expect(openSheet).toHaveBeenCalled();
    expect(push.subscribe).not.toHaveBeenCalled();
  });
});

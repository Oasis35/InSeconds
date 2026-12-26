import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayerNotificationsComponent } from './player-notifications.component';

describe('PlayerNotificationsComponent', () => {
  it("demande l'essai et la réinitialisation, et dit l'issue par appareil", async () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlayerNotificationsComponent);
    fixture.componentRef.setInput('devices', ['Chrome · Android']);
    fixture.componentRef.setInput('results', [{ device: 'Chrome · Android', outcome: 'sent' }]);
    const asked: string[] = [];
    fixture.componentInstance.tested.subscribe(() => asked.push('test'));
    fixture.componentInstance.resetAsked.subscribe(() => asked.push('reset'));
    await fixture.whenStable();
    const host = fixture.nativeElement as HTMLElement;

    host.querySelector<HTMLButtonElement>('[data-testid="notification-test"]')!.click();
    host.querySelector<HTMLButtonElement>('[data-testid="notification-reset"]')!.click();

    expect(asked).toEqual(['test', 'reset']);
    expect(host.querySelector('[data-testid="notification-result"]')!.textContent).toContain('notificationOutcome.sent');
  });
});

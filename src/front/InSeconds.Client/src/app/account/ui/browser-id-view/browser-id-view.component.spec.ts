import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { BrowserIdViewComponent } from './browser-id-view.component';

describe('BrowserIdViewComponent', () => {
  function render(copied = false) {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(BrowserIdViewComponent);
    fixture.componentRef.setInput('playerId', '0a1b2c3d-4e5f-6789-abcd-ef0123456789');
    fixture.componentRef.setInput('copied', copied);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it("montre les 8 premiers caractères et garde l'identifiant complet en infobulle", () => {
    const { element } = render();

    expect(element.querySelector('[data-testid="browser-id"]')!.textContent).toBe('0a1b2c3d');
    expect(element.querySelector('button')!.getAttribute('title')).toBe('0a1b2c3d-4e5f-6789-abcd-ef0123456789');
  });

  it('émet la demande de copie au clic et dit « copié » ensuite', () => {
    const { fixture, element } = render();
    let emitted = 0;
    fixture.componentInstance.copyId.subscribe(() => emitted++);

    element.querySelector('button')!.click();
    expect(emitted).toBe(1);
    expect(element.querySelector('button')!.textContent).toContain('account.browserId.copy');

    fixture.componentRef.setInput('copied', true);
    fixture.detectChanges();
    expect(element.querySelector('button')!.textContent).toContain('account.browserId.copied');
  });
});

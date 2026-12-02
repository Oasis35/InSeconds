import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { AdminLoadErrorComponent } from './admin-load-error.component';

describe('AdminLoadErrorComponent', () => {
  function render(traceId: string | null) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(AdminLoadErrorComponent);
    fixture.componentRef.setInput('messageKey', 'errors.unexpected');
    fixture.componentRef.setInput('traceId', traceId);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('montre le message et son code d\'erreur', () => {
    const { element } = render('abc123');
    expect(element.querySelector('[role="alert"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="error-code"]')?.textContent).toBe('abc123');
  });

  it('émet « retry » au clic sur Réessayer', () => {
    const { fixture, element } = render(null);
    const retried = vi.fn();
    fixture.componentInstance.retry.subscribe(retried);

    (element.querySelector('[data-testid="admin-retry"]') as HTMLButtonElement).click();

    expect(retried).toHaveBeenCalledTimes(1);
  });
});

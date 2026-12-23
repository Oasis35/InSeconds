import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ServiceDownComponent } from './service-down.component';

describe('ServiceDownComponent', () => {
  it("couvre l'écran, annonce la panne (role alert) et montre la reconnexion", () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(ServiceDownComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    const overlay = element.querySelector('[data-testid="service-down"]')!;
    expect(overlay.getAttribute('role')).toBe('alert');
    expect(overlay.classList).toContain('fixed');
    expect(element.querySelector('h1')!.textContent).toContain('shell.serviceDown.title');
    expect(element.textContent).toContain('shell.serviceDown.reconnecting');
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ADMIN_DOMAINS } from '../../../domain/admin-navigation';
import { AdminBottomNavComponent } from './admin-bottom-nav.component';

describe('AdminBottomNavComponent', () => {
  function render(active: 'pilotage' | 'jeux' | 'contenu' | 'communaute' | null): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(AdminBottomNavComponent);
    fixture.componentRef.setInput('active', active);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it("montre les quatre domaines, chacun menant à sa page d'arrivée", () => {
    const element = render(null);

    for (const domain of ADMIN_DOMAINS) {
      expect(element.querySelector(`[data-testid="domain-${domain.id}"]`)!.getAttribute('href')).toBe(`/admin/${domain.landing}`);
    }
    expect(element.querySelectorAll('a')).toHaveLength(4);
  });

  it('allume le domaine ouvert, et lui seul', () => {
    const element = render('contenu');

    expect(element.querySelector('[data-testid="domain-contenu"]')!.getAttribute('aria-current')).toBe('page');
    expect(element.querySelector('[data-testid="domain-pilotage"]')!.getAttribute('aria-current')).toBeNull();
    expect(element.querySelector('[data-testid="domain-contenu"]')!.classList).toContain('is-active');
  });

  it("garde des cibles tactiles d'au moins 44 px", () => {
    for (const link of Array.from(render(null).querySelectorAll('a'))) expect(link.classList).toContain('min-h-11');
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ADMIN_DOMAINS } from '../../../domain/admin-navigation';
import { AdminRailComponent } from './admin-rail.component';

describe('AdminRailComponent', () => {
  function render(inputs: { page?: string | null; systemAlerts?: number | null; attention?: string[] } = {}) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(AdminRailComponent);
    fixture.componentRef.setInput('counts', { candidates: 3 });
    fixture.componentRef.setInput('page', inputs.page ?? null);
    fixture.componentRef.setInput('systemAlerts', inputs.systemAlerts ?? null);
    fixture.componentRef.setInput('attention', inputs.attention ?? []);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('liste toutes les pages de tous les domaines et marque la page ouverte', () => {
    const { element } = render({ page: 'joueurs' });
    const total = ADMIN_DOMAINS.reduce((sum, domain) => sum + domain.sections.length, 0);

    expect(element.querySelectorAll('[data-testid^="rail-"][href]')).toHaveLength(total);
    expect(element.querySelector('[data-testid="rail-joueurs"]')!.getAttribute('aria-current')).toBe('page');
    expect(element.querySelector('[data-testid="rail-audience"]')!.getAttribute('aria-current')).toBeNull();
  });

  it("demande la recherche globale au clic sur la loupe", () => {
    const { fixture, element } = render();
    let requested = 0;
    fixture.componentInstance.searchRequested.subscribe(() => requested++);

    element.querySelector<HTMLButtonElement>('[data-testid="search-open"]')!.click();

    expect(requested).toBe(1);
  });

  it("n'affiche l'état technique qu'une fois lu, en rouge avec le nombre d'alertes quand il y en a", () => {
    expect(render().element.querySelector('[data-testid="rail-system-status"]')).toBeNull();
    TestBed.resetTestingModule();
    const { element } = render({ systemAlerts: 2 });
    const status = element.querySelector('[data-testid="rail-system-status"]')!;
    expect(status.textContent).toContain('2');
    expect((status as HTMLElement).style.color).toContain('--text-error');
  });
});

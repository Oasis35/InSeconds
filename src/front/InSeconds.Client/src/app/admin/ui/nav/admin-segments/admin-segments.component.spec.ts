import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ADMIN_DOMAINS } from '../../../domain/admin-navigation';
import { AdminSegmentsComponent } from './admin-segments.component';

describe('AdminSegmentsComponent', () => {
  const contenu = ADMIN_DOMAINS.find(domain => domain.id === 'contenu')!;

  function render(page: string | null, attention: string[] = [], candidates: number | null = 4): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(AdminSegmentsComponent);
    fixture.componentRef.setInput('domain', contenu);
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('counts', { candidates });
    fixture.componentRef.setInput('attention', attention);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre une cible tactile par page du domaine et marque seulement la page ouverte', () => {
    const element = render('remplacements');

    expect(element.querySelectorAll('a')).toHaveLength(contenu.sections.length);
    expect(element.querySelector('[data-testid="segment-remplacements"]')!.getAttribute('aria-current')).toBe('page');
    expect(element.querySelector('[data-testid="segment-catalogue"]')!.getAttribute('aria-current')).toBeNull();
    expect(element.querySelector('a')!.classList).toContain('min-h-11');
  });

  it("ajoute l'effectif des candidats, et le tait à zéro ou tant qu'il est inconnu", () => {
    expect(render(null).querySelector('[data-testid="segment-a-valider"]')!.textContent).toContain('· 4');
    TestBed.resetTestingModule();
    expect(render(null, [], 0).querySelector('[data-testid="segment-a-valider"]')!.textContent).not.toContain('·');
    TestBed.resetTestingModule();
    expect(render(null, [], null).querySelector('[data-testid="segment-a-valider"]')!.textContent).not.toContain('·');
  });

  it("pose un point d'attention, lu aux lecteurs d'écran, sur les pages qui le demandent", () => {
    const element = render(null, ['sources']);

    const alert = element.querySelector('[data-testid="segment-sources"] [data-testid="section-alert"]');
    expect(alert).not.toBeNull();
    expect(element.querySelectorAll('[data-testid="section-alert"]')).toHaveLength(1);
    expect(element.querySelector('[data-testid="segment-sources"] .sr-only')!.textContent).toContain('admin.nav.attention');
  });

  it('ne coupe aucun libellé : la barre défile à l\'horizontale', () => {
    const element = render('remplacements');

    expect(element.querySelector('nav')!.classList).toContain('overflow-x-auto');
    expect(element.querySelector('a')!.classList).toContain('shrink-0');
    expect(element.querySelector('a span.truncate')).toBeNull();
  });
});

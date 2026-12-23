import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { MonthNavComponent } from './month-nav.component';

describe('MonthNavComponent', () => {
  function render(inputs: { previous: string | null; next: string | null }): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(MonthNavComponent);
    fixture.componentRef.setInput('month', '2026-11');
    fixture.componentRef.setInput('previous', inputs.previous);
    fixture.componentRef.setInput('next', inputs.next);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre le mois et deux flèches qui sont de vrais liens quand il y a un mois de chaque côté', () => {
    const element = render({ previous: '2026-10', next: '2026-12' });

    expect(element.querySelector('[data-testid="month-label"]')!.textContent).toMatch(/novembre/i);
    expect(element.querySelector('a[data-testid="month-previous"]')!.getAttribute('href')).toContain('mois=2026-10');
    expect(element.querySelector('a[data-testid="month-next"]')!.getAttribute('href')).toContain('mois=2026-12');
  });

  it('une phrase sous le mois, seulement si on la donne', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(MonthNavComponent);
    fixture.componentRef.setInput('month', '2026-11');
    fixture.detectChanges();
    const note = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="month-note"]');
    expect(note()).toBeNull();

    fixture.componentRef.setInput('note', 'Ton meilleur jour : le 11');
    fixture.detectChanges();
    expect(note()?.textContent).toBe('Ton meilleur jour : le 11');
  });

  it("éteint la flèche d'un côté sans mois : ni lien ni lecture par un lecteur d'écran", () => {
    const element = render({ previous: null, next: null });

    expect(element.querySelector('a')).toBeNull();
    expect(element.querySelectorAll('.arrow.off[aria-hidden="true"]')).toHaveLength(2);
  });
});

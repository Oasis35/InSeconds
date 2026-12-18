import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { NewYearBadgeComponent } from './new-year-badge.component';

function create(phase: 'eve' | 'year', year: number, lively: boolean, bursts = false) {
  const fixture = TestBed.createComponent(NewYearBadgeComponent);
  fixture.componentRef.setInput('phase', phase);
  fixture.componentRef.setInput('year', year);
  fixture.componentRef.setInput('lively', lively);
  fixture.componentRef.setInput('bursts', bursts);
  fixture.detectChanges();
  return fixture;
}

describe('NewYearBadgeComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));
  afterEach(() => vi.useRealTimers());

  it('la veille : l\'année qui finit, fixe, même sur l\'accueil', () => {
    const element = create('eve', 2026, true).nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="new-year-year"]')?.textContent).toBe('2026');
    expect(element.querySelector('[data-testid="new-year-greeting"]')).toBeNull();
  });

  it('hors accueil : l\'année qui commence, fixe', () => {
    const element = create('year', 2027, false).nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="new-year-year"]')?.textContent).toBe('2027');
    expect(element.querySelector('[data-testid="new-year-greeting"]')).toBeNull();
  });

  it('sur l\'accueil : alterne l\'année et le voeu, les deux textes restant dans la pastille', () => {
    vi.useFakeTimers();
    const fixture = create('year', 2027, true);
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="new-year-year"]')?.classList.contains('on')).toBe(true);
    expect(element.querySelector('[data-testid="new-year-greeting"]')).not.toBeNull();

    vi.advanceTimersByTime(4200);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="new-year-greeting"]')?.classList.contains('on')).toBe(true);
    expect(element.querySelector('[data-testid="new-year-year"]')?.classList.contains('on')).toBe(false);
  });

  it('n\'a de gerbes que si la page les demande', () => {
    expect(create('year', 2027, true).nativeElement.querySelector('app-sparkle-burst')).toBeNull();
    expect(create('year', 2027, true, true).nativeElement.querySelector('app-sparkle-burst')).not.toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { HistorySummaryComponent } from './history-summary.component';

describe('HistorySummaryComponent', () => {
  function render(average: number | null, best: number | null): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(HistorySummaryComponent);
    fixture.componentRef.setInput('countKey', 'ui.history.count');
    fixture.componentRef.setInput('bestKey', 'ui.history.best');
    fixture.componentRef.setInput('count', 12);
    fixture.componentRef.setInput('average', average);
    fixture.componentRef.setInput('best', best);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche le nombre de parties, la moyenne et la meilleure', () => {
    const element = render(742, 980);

    expect(element.querySelector('[data-testid="history-count"]')!.textContent).toBe('12');
    expect(element.querySelector('[data-testid="history-average"]')!.textContent).toContain('742');
    expect(element.querySelector('[data-testid="history-best"]')!.textContent).toContain('980');
  });

  it("n'invente aucun score quand il n'y a pas encore de partie", () => {
    const element = render(null, null);

    expect(element.querySelector('[data-testid="history-average"]')!.textContent).not.toMatch(/\d/);
    expect(element.querySelector('[data-testid="history-best"]')!.textContent).not.toMatch(/\d/);
  });
});

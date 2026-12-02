import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { StatsPeriodComponent } from './stats-period.component';

describe('StatsPeriodComponent', () => {
  function render(period: number) {
    TestBed.configureTestingModule({ imports: [StatsPeriodComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(StatsPeriodComponent);
    fixture.componentRef.setInput('period', period);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('trois périodes, celle qui est lue est marquée', () => {
    const { element } = render(30);
    const buttons = Array.from(element.querySelectorAll('button'));

    expect(buttons.map(b => b.getAttribute('data-testid'))).toEqual(['period-7', 'period-30', 'period-90']);
    expect(buttons.map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
  });

  it('annonce la période choisie', () => {
    const { fixture, element } = render(30);
    const chosen = vi.fn();
    fixture.componentInstance.periodSelected.subscribe(chosen);

    element.querySelector<HTMLElement>('[data-testid="period-7"]')!.click();

    expect(chosen).toHaveBeenCalledWith(7);
  });
});

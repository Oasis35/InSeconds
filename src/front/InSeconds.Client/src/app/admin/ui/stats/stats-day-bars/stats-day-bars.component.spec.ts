import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { StatsDayBarsComponent } from './stats-day-bars.component';

describe('StatsDayBarsComponent', () => {
  function render() {
    TestBed.configureTestingModule({ imports: [StatsDayBarsComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(StatsDayBarsComponent);
    fixture.componentRef.setInput('bars', [{ day: '2026-11-24', parts: [2, 2] }, { day: '2026-11-25', parts: [1] }]);
    fixture.componentRef.setInput('legend', [{ labelKey: 'a', color: 'var(--color-success)' }, { labelKey: 'b', color: 'var(--color-fail)' }]);
    fixture.componentRef.setInput('ariaLabel', 'x');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('un jour par ligne du tableau, en jj/mm, une part absente sans donnée (« - », jamais un zéro inventé)', () => {
    const rows = Array.from(render().querySelectorAll('[data-testid="bar-chart-table"] tbody tr'));
    expect(rows.map(r => Array.from(r.children).map(c => c.textContent).join(' '))).toEqual(['24/11 2 2', '25/11 1 -']);
  });
});

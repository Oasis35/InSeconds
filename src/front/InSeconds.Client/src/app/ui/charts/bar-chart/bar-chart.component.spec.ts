import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { BarChartComponent, BarChartSeries } from './bar-chart.component';

describe('BarChartComponent', () => {
  function render(series: BarChartSeries[]) {
    TestBed.configureTestingModule({ imports: [BarChartComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(BarChartComponent);
    fixture.componentRef.setInput('labels', ['24/11', '25/11']);
    fixture.componentRef.setInput('series', series);
    fixture.componentRef.setInput('stacked', true);
    fixture.componentRef.setInput('ariaLabel', 'chart.label');
    fixture.detectChanges();
    return fixture;
  }

  const two: BarChartSeries[] = [
    { labelKey: 'a', color: 'var(--color-violet)', values: [2, 1] },
    { labelKey: 'b', color: 'var(--color-accent-2)', values: [3, 0] },
  ];

  it("un canvas décrit par son aria-label, doublé d'un tableau avec toutes les valeurs", () => {
    const element = render(two).nativeElement as HTMLElement;
    expect(element.querySelector('canvas')!.getAttribute('aria-label')).toBe('chart.label');
    const rows = Array.from(element.querySelectorAll('[data-testid="bar-chart-table"] tbody tr'));
    expect(rows.map(r => Array.from(r.children).map(c => c.textContent).join(' '))).toEqual(['24/11 2 3', '25/11 1 0']);
  });

  it('le tableau lisible est masqué par sa boîte, pas par lui-même (un tableau garde sa hauteur et allongerait la page)', () => {
    const table = (render(two).nativeElement as HTMLElement).querySelector('[data-testid="bar-chart-table"]')!;
    expect(table.classList).not.toContain('sr-only');
    expect(table.parentElement!.classList).toContain('sr-only');
  });

  it("la légende ne s'écrit qu'avec plusieurs séries", () => {
    expect(render(two).nativeElement.querySelector('[data-testid="bar-chart-legend"]')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(render([two[0]]).nativeElement.querySelector('[data-testid="bar-chart-legend"]')).toBeNull();
  });

  it('une valeur absente est « - » dans le tableau, pas un zéro', () => {
    const element = render([{ labelKey: 'a', color: 'var(--color-violet)', values: [2, null] }]).nativeElement as HTMLElement;
    const rows = Array.from(element.querySelectorAll('[data-testid="bar-chart-table"] tbody tr'));
    expect(rows.map(r => r.lastElementChild!.textContent)).toEqual(['2', '-']);
  });

  it('suit un changement de valeurs sans casser', async () => {
    const fixture = render(two);
    await fixture.whenStable();
    fixture.componentRef.setInput('series', [{ labelKey: 'a', color: 'var(--color-violet)', values: [5, 6] }, two[1]]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('tbody tr td')!.textContent).toBe('5');
  });
});

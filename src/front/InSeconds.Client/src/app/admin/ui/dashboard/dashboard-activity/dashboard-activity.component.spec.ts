import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';
import { BarChartComponent } from '../../../../ui/charts/bar-chart/bar-chart.component';
import { addDays, todayUtc } from '../../../domain/dashboard';
import { DashboardActivityComponent } from './dashboard-activity.component';

describe('DashboardActivityComponent', () => {
  const today = todayUtc(new Date());
  const yesterday = addDays(today, -1);

  function render(inputs: { activity?: { day: string; playerCount: number }[]; selectedDay?: string | null; peak?: number } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DashboardActivityComponent);
    fixture.componentRef.setInput('activity', inputs.activity ?? [{ day: yesterday, playerCount: 4 }]);
    fixture.componentRef.setInput('selectedDay', inputs.selectedDay === undefined ? yesterday : inputs.selectedDay);
    fixture.componentRef.setInput('total', 4);
    fixture.componentRef.setInput('peak', inputs.peak ?? 4);
    const picked: string[] = [];
    fixture.componentInstance.daySelected.subscribe(day => picked.push(day));
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement, picked };
  }

  it("un graphique de la façade décrit par son aria-label, avec son tableau de repli : un point par jour, les jours sans partie à zéro", () => {
    const { element } = render();

    expect(element.querySelector('canvas')!.getAttribute('aria-label')).toBe('admin.dashboard.activityChartLabel');
    const rows = Array.from(element.querySelectorAll('[data-testid="bar-chart-table"] tbody tr'));
    expect(rows).toHaveLength(30);
    expect(rows.at(-1)!.lastElementChild!.textContent).toBe('0');
    expect(rows.at(-2)!.lastElementChild!.textContent).toBe('4');
  });

  it('met en avant la barre du jour affiché', () => {
    const { fixture } = render();

    const chart = fixture.debugElement.query(By.directive(BarChartComponent)).componentInstance as BarChartComponent;
    expect(chart.highlightIndex()).toBe(28);
  });

  it("un toucher sur la colonne d'un jour le choisit", () => {
    const { fixture, picked } = render();

    const chart = fixture.debugElement.query(By.directive(BarChartComponent)).componentInstance as BarChartComponent;
    chart.indexSelected.emit(29);

    expect(picked).toEqual([today]);
  });

  it('sans partie sur la période : un message, pas de graphique', () => {
    const { element } = render({ activity: [], peak: 0 });

    expect(element.querySelector('canvas')).toBeNull();
    expect(element.textContent).toContain('admin.dashboard.noCompletedInPeriod');
  });
});

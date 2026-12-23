import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { EAR_PROFILE } from '../../data-access/testing/fake-daily-api';
import { EarProfileChartComponent } from './ear-profile-chart.component';

describe('EarProfileChartComponent', () => {
  function render(points = EAR_PROFILE().points, unit: 'week' | 'month' = 'week') {
    TestBed.configureTestingModule({ imports: [EarProfileChartComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(EarProfileChartComponent);
    fixture.componentRef.setInput('points', points);
    fixture.componentRef.setInput('unit', unit);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('trace sa courbe et celle des joueurs, avec un point sur la dernière semaine', () => {
    const el = render();

    expect(el.querySelectorAll('polyline')).toHaveLength(3);
  });

  it('avec une seule semaine (ou un seul mois) jouée, dit ce qu\'il manque pour la courbe', () => {
    const points = [{ start: '2026-11-16', average: 500, playersAverage: null, games: 2 }];
    const soon = (el: HTMLElement) => el.querySelector('[data-testid="ear-profile-chart-soon"]')?.textContent;

    expect(soon(render(points))).toBe('daily.profile.curveSoon.week');
    TestBed.resetTestingModule();
    expect(soon(render(points, 'month'))).toBe('daily.profile.curveSoon.month');
  });

  it('avec deux semaines, pas de phrase', () => {
    expect(render().querySelector('[data-testid="ear-profile-chart-soon"]')).toBeNull();
  });

  it('sans aucune valeur, rien', () => {
    const el = render([{ start: '2026-11-16', average: null, playersAverage: null, games: 0 }]);

    expect(el.querySelector('svg')).toBeNull();
  });
});

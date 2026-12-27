import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ModeActivity } from '../../domain/mode-activity';
import { ModeActivityComponent } from './mode-activity.component';

describe('ModeActivityComponent', () => {
  const activity: ModeActivity = {
    today: { day: '2026-02-10', games: 3, finished: 1, players: 2, extra: 4 },
    days: Array.from({ length: 40 }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), games: 40, finished: 30, players: 5, extra: 1 })),
  };

  function render(value: ModeActivity = activity) {
    TestBed.configureTestingModule({ imports: [ModeActivityComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ModeActivityComponent);
    fixture.componentRef.setInput('activity', value);
    fixture.componentRef.setInput('extraLabelKey', 'admin.activity.created');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const text = (id: string) => element.querySelector(`[data-testid="${id}"] p`)?.textContent?.replace(/\s/g, ' ');
    const bars = () => element.querySelectorAll('[data-testid="bar-chart-table"] tbody tr').length;
    return { fixture, element, text, bars };
  }

  it('aujourd\'hui à part, puis 30 jours terminés : parties et défis en total, joueurs par jour', () => {
    const { text, bars, element } = render();
    expect(['games', 'players', 'extra'].map(id => text(`today-${id}`))).toEqual(['3', '2', '4']);
    expect(['games', 'players', 'extra'].map(id => text(`period-${id}`))).toEqual(['1 200', '5', '30']);
    expect(element.querySelector('[data-testid="period-games"]')?.textContent).toContain('admin.activity.finished');
    expect(bars()).toBe(30);
    expect(element.querySelector('[data-testid="mode-chart-title"]')?.textContent).toBe('admin.activity.gamesByDay');
  });

  it('changer de période recalcule les chiffres et les barres, « Tout » prend tout l\'historique', () => {
    const { fixture, element, text, bars } = render();
    (element.querySelector('[data-testid="period-7"]') as HTMLElement).click();
    fixture.detectChanges();
    expect([text('period-games'), bars()]).toEqual(['280', 7]);
    (element.querySelector('[data-testid="period-0"]') as HTMLElement).click();
    fixture.detectChanges();
    expect([text('period-games'), bars()]).toEqual(['1 600', 40]);
  });

  it('un seul : au singulier, et zéro aussi en français', () => {
    const { element } = render({ today: { day: '2026-02-10', games: 1, players: 0, extra: 2 }, days: [] });
    expect(['games', 'players', 'extra'].map(id => element.querySelector(`[data-testid="today-${id}"] p:last-child`)?.textContent)).toEqual(['admin.activity.gamesOne', 'admin.activity.playersOne', 'admin.activity.created']);
  });

  it('aucun jour terminé : des zéros et pas de graphique', () => {
    const { text, element } = render({ today: activity.today, days: [] });
    expect(text('period-games')).toBe('0');
    expect(element.querySelector('app-bar-chart')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HISTORY } from '../../data-access/testing/fake-daily-api';
import { HistoryCalendarComponent } from './history-calendar.component';

describe('HistoryCalendarComponent', () => {
  function render(history = HISTORY()) {
    TestBed.configureTestingModule({ imports: [HistoryCalendarComponent], providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(HistoryCalendarComponent);
    fixture.componentRef.setInput('history', history);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('une case par jour du mois, chaque jour de défi mène à ses réponses ou au défi', () => {
    const el = render();

    expect(el.querySelectorAll('.day')).toHaveLength(30);
    expect(el.querySelector('[data-testid="history-day-2026-11-19"]')?.getAttribute('href')).toBe('/history/daily/2026-11-19');
    expect(el.querySelector('[data-testid="history-day-2026-11-18"]')?.getAttribute('data-state')).toBe('missed');
    expect(el.querySelector('[data-testid="history-day-2026-11-20"]')?.getAttribute('href')).toBe('/daily');
    // Un jour sans défi n'est pas un lien.
    expect(el.querySelector('[data-testid="history-day-2026-11-01"]')).toBeNull();
  });

  it('une case jouée est teintée selon son score', () => {
    const el = render();

    const played = el.querySelector<HTMLElement>('[data-testid="history-day-2026-11-19"]')!;
    expect(played.style.getPropertyValue('--cell')).toContain('rgb(var(--rgb-accent-3)');
  });

  it('en tête : ses jours joués sur les défis du mois, et son meilleur jour', () => {
    const el = render();
    expect(el.querySelector('app-block-tile')?.textContent).toContain('1/2');
    expect(el.querySelector('[data-testid="month-note"]')?.textContent).toBe('daily.history.month.bestDay');
  });

  it('le 1er du mois avant sa partie : « 0 », jamais « 0/0 »', () => {
    expect(render(HISTORY({ monthPlayedCount: 0, monthPublishedCount: 0 })).querySelector('[data-testid="block-tile-value"]')?.textContent).toBe('0');
  });

  it('sans partie ce mois-ci, la phrase le dit', () => {
    expect(render(HISTORY({ days: [], monthPlayedCount: 0 })).querySelector('[data-testid="month-note"]')?.textContent).toBe('daily.history.month.none');
  });

  it('les chiffres du mois', () => {
    const el = render();

    const value = (id: string) => el.querySelector(`[data-testid="${id}"] [data-testid="stat-value"]`)?.textContent?.replace(/\s/g, '');
    expect(value('history-month-played')).toBe('1');
    expect(el.querySelector('[data-testid="history-month-played"] [data-testid="stat-sub"]')?.textContent).toBe('daily.profile.outOf');
    expect(el.querySelector<HTMLElement>('[data-testid="history-month-played"] [data-testid="stat-ring"]')?.style.getPropertyValue('--ratio')).toBe('50%');
    expect(value('history-month-best')).toBe('2140');
  });
});

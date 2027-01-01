import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HISTORY } from '../../data-access/testing/fake-daily-api';
import { HistoryCalendarComponent } from './history-calendar.component';

describe('HistoryCalendarComponent', () => {
  // Les chiffres se lisent à leur place finale.
  const flag = globalThis.window as { __disableAnimations?: boolean };
  beforeEach(() => (flag.__disableAnimations = true));
  afterEach(() => delete flag.__disableAnimations);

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

  it('le mois se remplit jour après jour, chaque case reste un lien ; quitter la page remet tout en place', () => {
    delete flag.__disableAnimations;
    TestBed.configureTestingModule({ imports: [HistoryCalendarComponent], providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(HistoryCalendarComponent);
    fixture.componentRef.setInput('history', HISTORY());
    fixture.detectChanges();
    TestBed.tick();
    const days = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('.day')];
    expect(days.at(-1)!.style.transform).not.toBe('');
    expect(days.filter(day => day.dataset['best'] === 'true').map(day => day.textContent?.trim())).toEqual(['19']);

    fixture.destroy();
    expect(days.every(day => day.style.transform === '' && day.style.opacity === '')).toBe(true);
  });
});

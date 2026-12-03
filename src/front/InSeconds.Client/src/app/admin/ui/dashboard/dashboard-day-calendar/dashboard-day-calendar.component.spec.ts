import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DashboardDayCalendarComponent } from './dashboard-day-calendar.component';

describe('DashboardDayCalendarComponent', () => {
  function render(selectedDay: string | null = '2026-11-23', minDay = '2026-09-15', maxDay = '2026-11-25') {
    TestBed.configureTestingModule({ imports: [DashboardDayCalendarComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DashboardDayCalendarComponent);
    fixture.componentRef.setInput('selectedDay', selectedDay);
    fixture.componentRef.setInput('minDay', minDay);
    fixture.componentRef.setInput('maxDay', maxDay);
    fixture.componentRef.setInput('locale', 'fr');
    const selected: string[] = [];
    fixture.componentInstance.daySelected.subscribe(day => selected.push(day));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const byId = (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
    const dayButtons = () => Array.from(element.querySelectorAll<HTMLElement>('[data-testid="calendar-day"]')).map(b => b.textContent?.trim());
    return { fixture, element, byId, dayButtons, selected };
  }

  it("s'ouvre sur le mois du jour affiché : chaque jour jusqu'à la borne se choisit, le jour affiché est mis en avant, aucune teinte", () => {
    const { byId, dayButtons, element } = render();

    expect(byId('calendar-month').textContent).toContain('Novembre 2026');
    expect(dayButtons()).toHaveLength(25);
    expect(element.querySelectorAll('[data-testid="calendar-day-empty"]')).toHaveLength(5);
    expect(element.querySelector('[aria-pressed="true"]')?.textContent?.trim()).toBe('23');
    const backgrounds = new Set(Array.from(element.querySelectorAll<HTMLElement>('[data-testid="calendar-day"]')).map(b => b.style.background));
    expect(backgrounds.size).toBe(1);
  });

  it("un clic sur un jour le donne ; ‹ › changent de mois dans les bornes (lancement du jeu, aujourd'hui)", () => {
    const { fixture, byId, dayButtons, selected } = render();
    expect(byId('calendar-next').hasAttribute('disabled')).toBe(true);
    expect(byId('calendar-previous').hasAttribute('disabled')).toBe(false);

    byId('calendar-previous').click();
    fixture.detectChanges();
    byId('calendar-previous').click();
    fixture.detectChanges();
    expect(byId('calendar-month').textContent).toContain('Septembre 2026');
    expect(dayButtons()).toHaveLength(16);
    expect(dayButtons()[0]).toBe('15');
    expect(byId('calendar-previous').hasAttribute('disabled')).toBe(true);

    fixture.nativeElement.querySelectorAll('[data-testid="calendar-day"]')[1].click();
    expect(selected).toEqual(['2026-09-16']);
  });

  it('le nom du mois ouvre la liste des mois : un choix saute au mois, la liste se referme', () => {
    const { fixture, byId, element, dayButtons } = render();

    byId('calendar-month').click();
    fixture.detectChanges();
    const options = Array.from(element.querySelectorAll<HTMLElement>('[data-testid="calendar-month-option"]'));
    expect(options.map(o => o.textContent?.trim())).toEqual(['Septembre 2026', 'Octobre 2026', 'Novembre 2026']);
    expect(element.querySelector('[data-testid="calendar-day"]')).toBeNull();

    options[1].click();
    fixture.detectChanges();
    expect(byId('calendar-month').textContent).toContain('Octobre 2026');
    expect(element.querySelector('[data-testid="calendar-months"]')).toBeNull();
    expect(dayButtons()).toHaveLength(31);
  });

  it("au clavier, les flèches vont au jour voisin (± 1, ± 7), le mois suit, jamais hors des bornes ; un seul jour est dans l'ordre de tabulation", async () => {
    const { fixture, element, byId } = render('2026-11-24');
    expect(element.querySelectorAll('[data-testid="calendar-day"][tabindex="0"]')).toHaveLength(1);
    const key = (day: string, name: string) =>
      element.querySelector<HTMLElement>(`[data-day="${day}"]`)!.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

    key('2026-11-24', 'ArrowRight');
    await fixture.whenStable();
    expect(document.activeElement).toBe(element.querySelector('[data-day="2026-11-25"]'));

    key('2026-11-25', 'ArrowRight');
    fixture.detectChanges();
    expect(byId('calendar-month').textContent).toContain('Novembre 2026');

    key('2026-11-24', 'ArrowUp');
    await fixture.whenStable();
    expect(element.querySelector('[data-day="2026-11-17"]')).not.toBeNull();
  });
});

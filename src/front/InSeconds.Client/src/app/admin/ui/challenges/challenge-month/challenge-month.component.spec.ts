import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { challengeStats } from '../../../data-access/testing/fake-challenges-api';
import { ChallengeStats } from '../../../domain/challenge';
import { ChallengeMonthComponent } from './challenge-month.component';

describe('ChallengeMonthComponent', () => {
  function render(options: { challenges?: ChallengeStats[]; previous?: boolean; next?: boolean; loading?: boolean } = {}) {
    TestBed.configureTestingModule({ imports: [ChallengeMonthComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ChallengeMonthComponent);
    fixture.componentRef.setInput('label', 'Octobre 2026');
    fixture.componentRef.setInput('month', '2026-10');
    fixture.componentRef.setInput('months', ['2027-01', '2026-10', '2026-09']);
    fixture.componentRef.setInput('locale', 'fr');
    fixture.componentRef.setInput('challenges', options.challenges ?? [challengeStats({ id: 5 }), challengeStats({ id: 4, date: '2026-10-04' })]);
    fixture.componentRef.setInput('canGoToPrevious', options.previous ?? true);
    fixture.componentRef.setInput('canGoToNext', options.next ?? false);
    fixture.componentRef.setInput('loading', options.loading ?? false);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  const byId = (element: HTMLElement, id: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`);

  it('le mois en titre et une ligne par défi', () => {
    const { element } = render();

    expect(byId(element, 'month-label')!.textContent).toContain('admin.history.monthChallenges');
    expect(element.querySelectorAll('[data-testid="challenge-table-row"]')).toHaveLength(2);
  });

  it('‹ › annoncent le changement de mois, et se grisent au bout de la liste', () => {
    const { fixture, element } = render({ previous: true, next: false });
    const previous = vi.fn();
    const next = vi.fn();
    fixture.componentInstance.previous.subscribe(previous);
    fixture.componentInstance.next.subscribe(next);

    expect(byId(element, 'month-next')!.disabled).toBe(true);
    expect(byId(element, 'month-previous')!.disabled).toBe(false);
    byId(element, 'month-previous')!.click();

    expect(previous).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });

  it('le nom du mois ouvre les mois rangés par année ; en choisir un l\'annonce et referme', () => {
    const { fixture, element } = render();
    const picked = vi.fn();
    fixture.componentInstance.monthPicked.subscribe(picked);
    expect(element.querySelector('[data-testid="month-grid"]')).toBeNull();

    byId(element, 'month-label')!.click();
    fixture.detectChanges();
    const grid = element.querySelector('[data-testid="month-grid"]')!;
    expect([...grid.querySelectorAll('p')].map(p => p.textContent)).toEqual(['2026', '2027']);
    expect([...grid.querySelectorAll('button')].map(b => b.dataset['month'])).toEqual(['2026-09', '2026-10', '2027-01']);
    expect(grid.querySelector('[data-month="2026-10"]')!.getAttribute('aria-pressed')).toBe('true');

    grid.querySelector<HTMLElement>('[data-month="2026-09"]')!.click();
    fixture.detectChanges();

    expect(picked).toHaveBeenCalledWith('2026-09');
    expect(element.querySelector('[data-testid="month-grid"]')).toBeNull();
  });

  it('Échap depuis le nom du mois referme la grille ; choisir un mois rend le focus au nom du mois', () => {
    const { fixture, element } = render();
    document.body.appendChild(element);
    const label = byId(element, 'month-label')!;

    label.click();
    fixture.detectChanges();
    label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(byId(element, 'month-grid')).toBeNull();

    label.click();
    fixture.detectChanges();
    const september = element.querySelector<HTMLElement>('[data-month="2026-09"]')!;
    september.focus();
    september.click();
    fixture.detectChanges();
    expect(document.activeElement).toBe(label);
  });

  it('un toucher sur une ligne annonce le défi choisi', () => {
    const { fixture, element } = render();
    const picked = vi.fn();
    fixture.componentInstance.challengePicked.subscribe(picked);

    element.querySelectorAll<HTMLElement>('[data-testid="challenge-table-row"]')[1].click();

    expect(picked).toHaveBeenCalledWith(4);
  });

  it('un mois en lecture ou sans défi : un message à la place du tableau', () => {
    expect(render({ loading: true }).element.querySelector('[data-testid="month-loading"]')).not.toBeNull();
    TestBed.resetTestingModule();
    const empty = render({ challenges: [] }).element;
    expect(empty.querySelector('[data-testid="month-empty"]')).not.toBeNull();
    expect(empty.querySelector('[data-testid="challenge-table"]')).toBeNull();
  });
});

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

    expect(byId(element, 'month-label')!.textContent).toContain('admin.game.monthChallenges');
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

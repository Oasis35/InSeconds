import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { CohortRow } from '../../../domain/stats';
import { StatsCohortTableComponent } from './stats-cohort-table.component';

describe('StatsCohortTableComponent', () => {
  function render(rows: CohortRow[], overall: CohortRow | null = null) {
    TestBed.configureTestingModule({ imports: [StatsCohortTableComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(StatsCohortTableComponent);
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('overall', overall);
    fixture.componentRef.setInput('labelPrefix', 'admin.sources');
    fixture.componentRef.setInput('knownKeys', ['instagram']);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const lines = (element: HTMLElement) =>
    Array.from(element.querySelectorAll('[data-testid="cohort-row"]')).map(e => Array.from(e.children).map(c => c.textContent!.replace(/\s+/g, ' ').trim()).join(' | ').replace(/([%·])(\d)/g, '$1 $2'));

  it('montre les arrivés et les taux J+1 / J+7, sous chacun « revenus / éligibles », un point sans éligible', () => {
    const element = render([
      { key: 'instagram', newPlayers: 12, day1Eligible: 10, day1Returned: 4, day7Eligible: 0, day7Returned: 0 },
      { key: 'google.com', newPlayers: 2, day1Eligible: 2, day1Returned: 1, day7Eligible: 0, day7Returned: 0 },
    ]);

    expect(lines(element)).toEqual(['admin.sources.instagram | 12 | 40 % 4 / 10 | · 0 / 0', 'google.com | 2 | 50 % 1 / 2 | · 0 / 0']);
  });

  it('la ligne « Tous » vient en premier', () => {
    const all: CohortRow = { key: 'all', newPlayers: 20, day1Eligible: 18, day1Returned: 9, day7Eligible: 10, day7Returned: 3 };
    const element = render([{ key: 'instagram', newPlayers: 12, day1Eligible: 10, day1Returned: 4, day7Eligible: 6, day7Returned: 1 }], all);

    expect(lines(element)).toEqual(['admin.stats.all | 20 | 50 % 9 / 18 | 30 % 3 / 10', 'admin.sources.instagram | 12 | 40 % 4 / 10 | 17 % 1 / 6']);
  });

  it('sous 10 éligibles, le taux est grisé (marqué petit) ; à 10 et plus, il garde sa couleur', () => {
    const element = render([
      { key: 'instagram', newPlayers: 12, day1Eligible: 10, day1Returned: 4, day7Eligible: 9, day7Returned: 5 },
    ]);
    const day1 = element.querySelector<HTMLElement>('[data-testid="cohort-day1"]')!;
    const day7 = element.querySelector<HTMLElement>('[data-testid="cohort-day7"]')!;

    expect(day1.getAttribute('data-small')).toBe('false');
    expect(day7.getAttribute('data-small')).toBe('true');
    expect(day1.firstElementChild!.getAttribute('style')).toContain('var(--color-success)');
    expect(day7.firstElementChild!.getAttribute('style')).toContain('var(--text-muted)');
  });

  it('sans ligne, un message à la place du tableau vide', () => {
    const element = render([]);

    expect(element.querySelector('[data-testid="cohort-empty"]')).not.toBeNull();
    expect(lines(element)).toEqual([]);
  });
});

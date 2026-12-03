import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { GameTotals } from '../../../domain/stats';
import { GameSummaryComponent } from './game-summary.component';

describe('GameSummaryComponent', () => {
  const totals = (overrides: Partial<GameTotals> = {}): GameTotals =>
    ({ completed: 9, abandoned: 2, expired: 2, pending: 2, started: 15, settled: 13, completionRate: 69, emptyDays: 0, ...overrides });

  function render(value: GameTotals, median: number | null = 3100) {
    TestBed.configureTestingModule({ imports: [GameSummaryComponent], providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(GameSummaryComponent);
    fixture.componentRef.setInput('totals', value);
    fixture.componentRef.setInput('medianScore', median);
    fixture.componentRef.setInput('days', 30);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (element: HTMLElement, id: string) => element.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  it('commencées, complétion et score médian', () => {
    const element = render(totals());

    expect(text(element, 'game-started')).toContain('15');
    expect(text(element, 'game-completion')).toContain('admin.game.rate');
    expect(text(element, 'game-median')).toContain('3100');
  });

  it('la légende donne chaque issue : terminées, abandonnées, inachevées, en cours', () => {
    const element = render(totals());

    expect(['completed', 'abandoned', 'expired', 'pending'].map(key => text(element, `game-${key}`))).toEqual([
      '9 admin.game.completed', '2 admin.game.abandoned', '2 admin.game.expired', '2 admin.game.pending',
    ]);
  });

  it('le taux dit son dénominateur : terminées sur commencées, en cours exclues', () => {
    expect(text(render(totals()), 'game-rate-def')).toContain('admin.game.rateDef');
  });

  it('sans partie tranchée : « - » plutôt que 0 %, et la définition le dit', () => {
    const element = render(totals({ completed: 0, abandoned: 0, expired: 0, pending: 3, started: 3, settled: 0, completionRate: null }), null);

    expect(text(element, 'game-completion')).toContain('-');
    expect(text(element, 'game-completion')).not.toContain('admin.game.rate ');
    expect(text(element, 'game-median')).toContain('-');
    expect(text(element, 'game-rate-def')).toContain('admin.game.rateNone');
  });

  it('sans partie commencée, pas de barre ni de légende', () => {
    const element = render(totals({ completed: 0, abandoned: 0, expired: 0, pending: 0, started: 0, settled: 0, completionRate: null }));

    expect(element.querySelector('[data-testid="game-legend"]')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlayerGame } from '../../../domain/registered-player';
import { PlayerHistoryComponent } from './player-history.component';

describe('PlayerHistoryComponent', () => {
  function render(games: readonly PlayerGame[] | null, status: 'idle' | 'loading' | 'error' = 'idle'): HTMLElement {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(PlayerHistoryComponent);
    fixture.componentRef.setInput('games', games);
    fixture.componentRef.setInput('status', status);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const game = (over: Partial<PlayerGame>): PlayerGame => ({ date: '2026-12-01', status: 'Completed', score: 640, freezesUsed: 0, freezeEarned: false, ...over });

  it('liste les parties avec leur date, leur état et leur score, un tiret sans score', () => {
    const element = render([game({}), game({ date: '2026-11-30', status: 'Abandoned', score: null })]);
    const rows = element.querySelectorAll('li');

    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('01/12/2026');
    expect(rows[0].textContent).toContain('640');
    expect(rows[1].textContent).toContain('admin.players.status.Abandoned');
    expect(rows[1].textContent).toContain('-');
  });

  it("montre l'icône d'un gel utilisé seulement sur les parties qui en ont pris", () => {
    const element = render([game({ freezesUsed: 1 }), game({ date: '2026-11-30' })]);

    expect(element.querySelectorAll('app-player-icon')).toHaveLength(1);
  });

  it("dit qu'il n'y a rien, charge ou échoue selon l'état, sans parties lues", () => {
    expect(render([]).textContent).toContain('admin.players.historyEmpty');
    TestBed.resetTestingModule();
    expect(render(null, 'loading').textContent).toContain('admin.players.historyLoading');
    TestBed.resetTestingModule();
    expect(render(null, 'error').textContent).toContain('admin.players.historyError');
  });

  it("garde les parties déjà lues quand un rechargement échoue", () => {
    expect(render([game({})], 'error').querySelectorAll('li')).toHaveLength(1);
  });
});

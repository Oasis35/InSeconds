import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { BoardLine } from '../../domain/live-board';
import { LiveBoardComponent } from './live-board.component';

const line = (pseudo: string, total: number, more: Partial<BoardLine> = {}): BoardLine =>
  ({ pseudo, friend: false, you: false, rank: 1, total, since: 1, state: 'searching', gain: 0, ...more });
const YOU = line('', 500, { you: true, rank: 2 });

describe('LiveBoardComponent', () => {
  function render(lines: readonly BoardLine[], final = false) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveBoardComponent);
    const show = async (next: readonly BoardLine[]) => { fixture.componentRef.setInput('lines', next); await fixture.whenStable(); };
    fixture.componentRef.setInput('final', final);
    const el = fixture.nativeElement as HTMLElement;
    return show(lines).then(() => ({ el, show, row: (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`)! }));
  }

  it('une ligne par joueur : son total, et où il en est', async () => {
    const { el, row } = await render([line('Léa', 700, { state: 'answered', since: 2 }), YOU]);
    expect(row('live-other').textContent).toContain('live.state.answered');
    expect(row('live-other').textContent).toContain('live.since');
    expect(row('live-you').textContent).toContain('live.state.searching');
    expect(el.querySelector('[data-testid="live-board-count"]')?.textContent).toContain('live.answersOne');
  });

  it('les points du morceau une fois connus ; rien que les totaux à la fin', async () => {
    const lines = [line('', 1350, { you: true, state: 'done', gain: 850 }), line('Tom', 0, { state: 'done' })];
    expect((await render(lines)).row('live-you').textContent).toContain('+850');
    TestBed.resetTestingModule();
    const end = await render(lines, true);
    expect(end.row('live-you').textContent).not.toContain('+850');
    expect(end.row('live-board-count').textContent).toContain('live.playersMany');
  });

  it('une ligne qui passe devant part de son ancienne place et rejoint la nouvelle', async () => {
    const { row, show } = await render([line('Léa', 700), YOU]);
    const before = row('live-you').getBoundingClientRect().top;
    await show([line('', 1350, { you: true, state: 'done', gain: 850 }), line('Léa', 700)]);
    const you = row('live-you');
    expect(you.previousElementSibling).toBeNull();
    // Elle glisse : encore près de son ancienne place, puis sans décalage.
    expect(Math.abs(you.getBoundingClientRect().top - before)).toBeLessThan(Math.abs(you.offsetTop - (you.nextElementSibling as HTMLElement).offsetTop));
    await vi.waitFor(() => expect(you.style.transform).toBe(''), { timeout: 2000 });
  });
});

import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LiveStanding, LiveStandings } from '../../domain/live-standings';
import { LiveStandingsComponent } from './live-standings.component';

const row = (rank: number, pseudo: string, score: number, more: Partial<LiveStanding> = {}): LiveStanding => ({ rank, pseudo, score, you: false, friend: false, ...more });

describe('LiveStandingsComponent', () => {
  function render(standings: LiveStandings) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LiveStandingsComponent);
    fixture.componentRef.setInput('standings', standings);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return (id: string) => [...el.querySelectorAll<HTMLElement>(`[data-testid="${id}"]`)];
  }

  it('le groupe : son nom, chacun à sa place, qui n\'a pas encore joué', () => {
    const q = render({ group: { name: 'Les Copains', rows: [row(1, 'Léa', 3480, { friend: true }), row(2, 'Moi', 3120, { you: true })], own: null, waiting: ['Nina'] }, everyone: null });
    expect(q('live-group')[0].textContent).toContain('Les Copains');
    expect(q('live-standing-row')[0].textContent).toMatch(/1.*Léa/s);
    expect(q('live-standing-you')[0].textContent).toContain('live.you');
    expect(q('live-not-yet')[0].textContent).toContain('live.standings.notYetOne');
    expect(q('live-everyone')).toHaveLength(0);
  });

  it('tous les joueurs : les premiers, puis sa place à part sous un trait', () => {
    const q = render({ group: null, everyone: { today: true, players: 34, rows: [row(1, 'Nico', 4250), row(2, 'Max92', 3900), row(3, 'Zoé_K', 3550)], own: row(12, 'Moi', 1850, { you: true }) } });
    expect(q('live-everyone')[0].textContent).toContain('live.standings.today');
    expect(q('live-standing-row')).toHaveLength(3);
    expect(q('live-standing-you')[0].textContent).toContain('12');
    expect(q('live-standing-you')[0].className).toContain('border-dashed');
    expect(q('live-group')).toHaveLength(0);
  });
});

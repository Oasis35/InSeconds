import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { DayPlayers } from '../../../domain/dashboard';
import { isTranslated } from '../../../domain/testing/translations';
import { DayPlayersComponent } from './day-players.component';

describe('DayPlayersComponent', () => {
  function render(day: DayPlayers) {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(DayPlayersComponent);
    fixture.componentRef.setInput('day', day);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const row = (mode: string) => element.querySelector<HTMLAnchorElement>(`[data-testid="day-mode-${mode}"]`)!;
    const width = (mode: string) => row(mode).querySelector<HTMLElement>('[style*="width"]')?.style.width;
    return { total: () => element.querySelector('[data-testid="day-players-total"]')?.textContent, row, width };
  }

  it('le total du jour, puis chaque mode avec sa part, qui mène à sa page', () => {
    const { total, row, width } = render({ players: 40, modes: [{ mode: 'live', players: 5 }, { mode: 'daily', players: 30 }, { mode: 'playlists', players: 12 }] });

    expect(total()).toContain('40');
    expect(total()).toContain('admin.dashboard.playersOfDay.other');
    expect(row('daily').textContent).toContain('30');
    expect(width('daily')).toBe('75%');
    expect(['daily', 'playlists', 'live'].map(m => row(m).getAttribute('href'))).toEqual(['/admin/historique', '/admin/playlists', '/admin/live']);
  });

  it('un jour sans personne : des zéros, un mode absent de la réponse compris', () => {
    const { total, row, width } = render({ players: 0, modes: [] });

    expect(total()).toContain('admin.dashboard.playersOfDay.one');
    expect(row('live').textContent).toContain('0');
    expect(width('live')).toBe('0%');
  });

  it('une part ne dépasse jamais la barre', () => {
    expect(render({ players: 3, modes: [{ mode: 'daily', players: 4 }] }).width('daily')).toBe('100%');
  });

  it('les libellés existent dans les deux langues', () => {
    for (const key of ['playersOfDay.one', 'playersOfDay.other', 'daily']) expect(isTranslated(`admin.dashboard.${key}`)).toEqual({ fr: true, en: true });
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { DayPlayers } from '../../../domain/dashboard';
import { isTranslated } from '../../../domain/testing/translations';
import { DayPlayersComponent } from './day-players.component';

describe('DayPlayersComponent', () => {
  function render(value: Partial<DayPlayers>, date: string | null = null) {
    const day: DayPlayers = { players: 1, modes: [], accountsCreated: 0, arrivals: [], ...value };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(DayPlayersComponent);
    fixture.componentRef.setInput('day', day);
    fixture.componentRef.setInput('date', date);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const row = (mode: string) => element.querySelector<HTMLAnchorElement>(`[data-testid="day-mode-${mode}"]`)!;
    const width = (mode: string) => row(mode).querySelector<HTMLElement>('[style*="width"]')?.style.width;
    const text = (id: string) => element.querySelector(`[data-testid="${id}"]`)?.textContent?.replace(/\s+/g, ' ').trim();
    return { text, total: () => element.querySelector('[data-testid="day-players-total"]')?.textContent, row, width };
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

  it('le Défi s\'ouvre sur le mois du jour affiché', () => {
    expect(render({}, '2026-10-05').row('daily').getAttribute('href')).toBe('/admin/historique?mois=2026-10');
  });

  it('les comptes ouverts, au singulier pour un seul ; les arrivées par source, seulement s\'il y en a', () => {
    const one = render({ accountsCreated: 1 });
    expect(one.text('day-accounts')).toMatch(/admin\.dashboard\.accountCreated(?!s)/);
    expect(one.text('day-arrivals')).toBeUndefined();

    const { text } = render({ accountsCreated: 4, arrivals: [{ source: 'direct', count: 12 }, { source: 'blog-inconnu', count: 3 }] });
    expect(text('day-accounts')).toContain('admin.dashboard.accountsCreated');
    expect(text('day-arrivals')).toContain('12 admin.sources.direct · 3 blog-inconnu');
  });

  it('les libellés existent dans les deux langues', () => {
    for (const key of ['playersOfDay.one', 'playersOfDay.other', 'daily']) expect(isTranslated(`admin.dashboard.${key}`)).toEqual({ fr: true, en: true });
  });
});

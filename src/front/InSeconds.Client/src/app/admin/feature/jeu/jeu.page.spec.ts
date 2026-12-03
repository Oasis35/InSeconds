import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { settle } from '../../../account/feature/testing/dom';
import { challengeStats, fakeChallengesApi, provideChallengesApiFake, statsPage } from '../../data-access/testing/fake-challenges-api';
import { fakeStatsApi, provideStatsApiFake, stats } from '../../data-access/testing/fake-stats-api';
import { JeuPage } from './jeu.page';

describe('JeuPage', () => {
  const october5 = challengeStats({ id: 5, date: '2026-10-05' });
  const october4 = challengeStats({ id: 4, date: '2026-10-04' });
  const september30 = challengeStats({ id: 3, date: '2026-09-30' });

  async function setup(api = fakeStatsApi()) {
    const router = { navigate: vi.fn(async () => true) };
    const challenges = fakeChallengesApi({
      loadStats: vi.fn(async (month?: string) => {
        const all = [october5, october4, september30];
        return month === '2026-09'
          ? statsPage([september30], { months: ['2026-10', '2026-09'], totalCount: 3 })
          : statsPage(all.filter(c => !month || c.date.startsWith(month)), { months: ['2026-10', '2026-09'], totalCount: 3 });
      }),
    });
    TestBed.configureTestingModule({
      imports: [JeuPage],
      providers: [provideStatsApiFake(api), provideChallengesApiFake(challenges), provideTranslateService(), { provide: Router, useValue: router }],
    });
    const fixture = TestBed.createComponent(JeuPage);
    await settle(fixture);
    return { api, challenges, router, fixture, element: fixture.nativeElement as HTMLElement };
  }

  const byId = (e: HTMLElement, id: string) => e.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('charge 30 jours et montre le bilan, les parties par jour, les scores, les réponses et les défis du mois', async () => {
    const { api, element } = await setup();

    expect(api.getStats).toHaveBeenCalledWith(30);
    for (const id of ['game-summary', 'stats-games', 'stats-scores', 'stats-answers-card', 'month-challenges']) {
      expect(byId(element, id), id).not.toBeNull();
    }
    // L'audience n'est pas ici.
    expect(byId(element, 'stats-sources')).toBeNull();
    expect(api.getPlayers).not.toHaveBeenCalled();
  });

  it('les jours sans partie sont dits, et la période entière est dans le tableau du graphique', async () => {
    const { element } = await setup();
    const rows = byId(element, 'stats-games')!.querySelectorAll('[data-testid="bar-chart-table"] tbody tr');

    expect(rows).toHaveLength(30);
    // 2 jours avec des parties sur 30 : 28 jours à zéro.
    expect(byId(element, 'game-empty-days')).not.toBeNull();
  });

  it('le bilan : terminées sur commencées, la partie en cours hors du taux', async () => {
    const { element } = await setup();

    // 15 terminées, 1 abandonnée, 2 inachevées, 1 en cours : 15 / 18.
    expect(byId(element, 'game-started')!.textContent).toContain('19');
    expect(byId(element, 'game-pending')!.textContent).toContain('1');
    expect(byId(element, 'game-rate-def')!.textContent).toContain('admin.game.rateDef');
  });

  it('un clic sur 90 jours relit la période', async () => {
    const { api, fixture, element } = await setup();

    byId(element, 'period-90')!.click();
    await settle(fixture);

    expect(api.getStats).toHaveBeenLastCalledWith(90);
  });

  it('les défis du mois : ‹ lit le mois précédent, une ligne ouvre Jour sur ce jour', async () => {
    const { router, fixture, element } = await setup();
    expect(element.querySelectorAll('[data-testid="challenge-table-row"]')).toHaveLength(2);
    expect(byId(element, 'month-next')!.hasAttribute('disabled')).toBe(true);

    byId(element, 'month-previous')!.click();
    await settle(fixture);
    expect(element.querySelectorAll('[data-testid="challenge-table-row"]')).toHaveLength(1);
    expect(byId(element, 'month-previous')!.hasAttribute('disabled')).toBe(true);

    element.querySelector<HTMLElement>('[data-testid="challenge-table-row"]')!.click();
    expect(router.navigate).toHaveBeenCalledWith(['/admin', 'dashboard'], { queryParams: { jour: '2026-09-30' } });
  });

  it('une erreur de lecture : le message et « Réessayer »', async () => {
    const failing = vi.fn()
      .mockRejectedValueOnce({ status: 500, code: 'common.unexpected', traceId: 'trace-7' })
      .mockImplementation((days: number) => Promise.resolve(stats({ days })));
    const { fixture, element } = await setup(fakeStatsApi({ getStats: failing }));

    expect(element.querySelector('app-error-message')?.textContent).toContain('trace-7');
    byId(element, 'admin-retry')!.click();
    await settle(fixture);

    expect(element.querySelector('app-error-message')).toBeNull();
    expect(byId(element, 'game-summary')).not.toBeNull();
  });
});

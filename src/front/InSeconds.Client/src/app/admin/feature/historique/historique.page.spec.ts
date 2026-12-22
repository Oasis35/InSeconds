import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, ParamMap, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { settle } from '../../../account/feature/testing/dom';
import { challengeStats, fakeChallengesApi, provideChallengesApiFake, statsPage } from '../../data-access/testing/fake-challenges-api';
import { HistoriquePage } from './historique.page';

describe('HistoriquePage', () => {
  const october5 = challengeStats({ id: 5, date: '2026-10-05' });
  const october4 = challengeStats({ id: 4, date: '2026-10-04' });
  const september30 = challengeStats({ id: 3, date: '2026-09-30' });
  const months = ['2026-10', '2026-09'];

  async function setup(options: { mois?: string; failFirst?: boolean } = {}) {
    const params = new BehaviorSubject<ParamMap>(convertToParamMap(options.mois ? { mois: options.mois } : {}));
    const router = {
      navigate: vi.fn(async (_commands: unknown[], extras?: { queryParams?: Record<string, string> }) => {
        if (extras?.queryParams?.['mois']) params.next(convertToParamMap({ mois: extras.queryParams['mois'] }));
        return true;
      }),
    };
    let failures = options.failFirst ? 1 : 0;
    const challenges = fakeChallengesApi({
      loadStats: vi.fn(async (month?: string) => {
        if (failures-- > 0) throw { status: 500, code: 'common.unexpected', traceId: 'trace-7' };
        const all = [october5, october4, september30];
        return statsPage(all.filter(c => !month || c.date.startsWith(month)), { months, totalCount: 3 });
      }),
    });
    TestBed.configureTestingModule({
      imports: [HistoriquePage],
      providers: [
        provideChallengesApiFake(challenges), provideTranslateService(), { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { queryParamMap: params } },
      ],
    });
    const fixture = TestBed.createComponent(HistoriquePage);
    await settle(fixture);
    return { router, fixture, element: fixture.nativeElement as HTMLElement };
  }

  const byId = (e: HTMLElement, id: string) => e.querySelector<HTMLElement>(`[data-testid="${id}"]`);
  const rows = (e: HTMLElement) => e.querySelectorAll<HTMLElement>('[data-testid="challenge-table-row"]');

  it('montre les défis du mois le plus récent, et rien d\'autre', async () => {
    const { element } = await setup();

    expect(rows(element)).toHaveLength(2);
    expect(byId(element, 'month-next')!.hasAttribute('disabled')).toBe(true);
    expect(element.querySelector('app-bar-chart')).toBeNull();
  });

  it('‹ lit le mois précédent et l\'écrit dans l\'adresse, sans empiler', async () => {
    const { router, fixture, element } = await setup();

    byId(element, 'month-previous')!.click();
    await settle(fixture);

    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { mois: '2026-09' }, replaceUrl: true }));
    expect(rows(element)).toHaveLength(1);
    expect(byId(element, 'month-previous')!.hasAttribute('disabled')).toBe(true);
  });

  it('?mois= ouvre ce mois-là ; un mois inconnu retombe sur un mois qui a des défis', async () => {
    expect(rows((await setup({ mois: '2026-09' })).element)).toHaveLength(1);
    TestBed.resetTestingModule();
    expect(rows((await setup({ mois: 'hier' })).element)).toHaveLength(2);
  });

  it('le nom du mois ouvre la grille des mois : en toucher un l\'affiche', async () => {
    const { fixture, element } = await setup();

    byId(element, 'month-label')!.click();
    await settle(fixture);
    element.querySelector<HTMLElement>('[data-month="2026-09"]')!.click();
    await settle(fixture);

    expect(rows(element)).toHaveLength(1);
    expect(byId(element, 'month-grid')).toBeNull();
  });

  it('une ligne ouvre Jour sur ce jour', async () => {
    const { router, element } = await setup({ mois: '2026-09' });

    rows(element)[0].click();

    expect(router.navigate).toHaveBeenCalledWith(['/admin', 'dashboard'], { queryParams: { jour: '2026-09-30' } });
  });

  it('une erreur de lecture : le message et « Réessayer »', async () => {
    const { fixture, element } = await setup({ failFirst: true });

    expect(element.querySelector('app-error-message')?.textContent).toContain('trace-7');
    byId(element, 'admin-retry')!.click();
    await settle(fixture);

    expect(element.querySelector('app-error-message')).toBeNull();
    expect(rows(element)).toHaveLength(2);
  });
});

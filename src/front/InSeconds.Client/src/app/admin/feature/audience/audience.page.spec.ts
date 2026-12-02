import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { settle } from '../../../account/feature/testing/dom';
import { fakeStatsApi, provideStatsApiFake, stats } from '../../data-access/testing/fake-stats-api';
import { AudiencePage } from './audience.page';

describe('AudiencePage', () => {
  async function setup(api = fakeStatsApi()) {
    TestBed.configureTestingModule({ imports: [AudiencePage], providers: [provideStatsApiFake(api), provideTranslateService()] });
    const fixture = TestBed.createComponent(AudiencePage);
    await settle(fixture);
    return { api, fixture, element: fixture.nativeElement as HTMLElement };
  }

  const byId = (e: HTMLElement, id: string) => e.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('charge 30 jours et les joueurs connus, et montre les blocs', async () => {
    const { api, element } = await setup();

    expect(api.getStats).toHaveBeenCalledWith(30);
    expect(api.getPlayers).toHaveBeenCalledTimes(1);
    for (const id of ['audience-figures', 'figure-known', 'dashboard-arrivals', 'stats-sources', 'stats-devices', 'audience-days']) {
      expect(byId(element, id), id).not.toBeNull();
    }
    // L'écran de la durée du jeu n'est pas ici.
    expect(byId(element, 'stats-games')).toBeNull();
  });

  it('arrivés, ont joué, actifs : les chiffres de la période', async () => {
    const { element } = await setup();

    expect(byId(element, 'figure-arrived')!.textContent).toContain('20');
    expect(byId(element, 'figure-played')!.textContent).toContain('18');
    expect(byId(element, 'figure-active')!.textContent).toContain('14');
  });

  it('la ligne « Tous » ouvre le tableau par source', async () => {
    const { element } = await setup();
    const first = byId(element, 'stats-sources')!.querySelector('[data-testid="cohort-row"]')!;

    expect(first.textContent).toContain('admin.stats.all');
    expect(first.textContent).toContain('20');
  });

  it('les arrivés sans source notée sont dits sous la barre des sources', async () => {
    const { element } = await setup();

    // 20 arrivés, 12 + 6 + 2 avec une source : aucun sans source ici.
    expect(byId(element, 'arrivals-unknown')).toBeNull();
    TestBed.resetTestingModule();
    const base = stats();
    const more = await setup(fakeStatsApi({ getStats: vi.fn(async () => stats({ overall: { ...base.overall, newPlayers: 25 } })) }));
    expect(byId(more.element, 'arrivals-unknown')).not.toBeNull();
  });

  it('un clic sur 7 jours relit la période', async () => {
    const { api, fixture, element } = await setup();

    byId(element, 'period-7')!.click();
    await settle(fixture);

    expect(api.getStats).toHaveBeenLastCalledWith(7);
  });

  it('une erreur de lecture : le message et « Réessayer », qui relit la période', async () => {
    const failing = vi.fn()
      .mockRejectedValueOnce({ status: 500, code: 'common.unexpected', traceId: 'trace-9' })
      .mockImplementation((days: number) => Promise.resolve(stats({ days })));
    const { fixture, element } = await setup(fakeStatsApi({ getStats: failing }));

    expect(element.querySelector('app-error-message')?.textContent).toContain('trace-9');
    byId(element, 'stats-retry')!.click();
    await settle(fixture);

    expect(failing).toHaveBeenCalledTimes(2);
    expect(element.querySelector('app-error-message')).toBeNull();
  });

  it('les joueurs connus qui ne se lisent pas masquent leur bloc sans casser la page', async () => {
    const { element } = await setup(fakeStatsApi({ getPlayers: vi.fn(() => Promise.reject(new Error('x'))) }));

    expect(byId(element, 'audience-figures')).not.toBeNull();
    expect(byId(element, 'figure-known')).toBeNull();
  });
});

import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { settle } from '../../../account/feature/testing/dom';
import { fakeStatsApi, provideStatsApiFake, stats } from '../../data-access/testing/fake-stats-api';
import { AdminNotificationsApi } from '../../data-access/notifications.api';
import { AudiencePage } from './audience.page';

describe('AudiencePage', () => {
  async function setup(api = fakeStatsApi()) {
    TestBed.configureTestingModule({ imports: [AudiencePage], providers: [provideStatsApiFake(api), provideTranslateService(), { provide: AdminNotificationsApi, useValue: { overview: () => Promise.resolve({ accounts: new Map([['a', { devices: [] }]]), guestCount: 2 }) } }] });
    const fixture = TestBed.createComponent(AudiencePage);
    await settle(fixture);
    return { api, fixture, element: fixture.nativeElement as HTMLElement };
  }

  const byId = (e: HTMLElement, id: string) => e.querySelector<HTMLElement>(`[data-testid="${id}"]`);

  it('charge 30 jours et montre les trois blocs', async () => {
    const { api, element } = await setup();

    expect(api.getStats).toHaveBeenCalledWith(30, null);
    for (const id of ['audience-figures', 'audience-weeks', 'audience-sources']) expect(byId(element, id), id).not.toBeNull();
    expect(element.querySelectorAll('[data-testid="figure-before"]')).toHaveLength(3);
    expect(element.querySelectorAll('[data-testid="source-row"]')).toHaveLength(3);
  });

  it("sans période d'avant, les chiffres restent sans comparaison", async () => {
    const { element } = await setup(fakeStatsApi({ getStats: vi.fn(async () => stats({ previous: null })) }));

    expect(byId(element, 'figure-per-day')!.textContent).toContain('19');
    expect(byId(element, 'figure-before')).toBeNull();
  });

  it('sans arrivé, le message seul, sans la légende du tableau', async () => {
    const { element } = await setup(fakeStatsApi({ getStats: vi.fn(async () => stats({ sources: [] })) }));

    expect(byId(element, 'sources-empty')).not.toBeNull();
    expect(byId(element, 'sources-hint')).toBeNull();
  });

  it("un mode qui ne compte pas toutes les arrivées le dit sous le tableau", async () => {
    const { element } = await setup(fakeStatsApi({ getStats: vi.fn(async () => stats({ everyArrival: false })) }));

    expect(byId(element, 'sources-hint')!.textContent).toBe('admin.audience.sourcesHintMode');
  });

  it('un clic sur 7 jours relit la période', async () => {
    const { api, fixture, element } = await setup();

    byId(element, 'period-7')!.click();
    await settle(fixture);

    expect(api.getStats).toHaveBeenLastCalledWith(7, null);
  });

  it('un clic sur un mode relit la même période, « Tous » y revient', async () => {
    const { api, fixture, element } = await setup();

    byId(element, 'mode-live')!.click();
    await settle(fixture);
    expect(api.getStats).toHaveBeenLastCalledWith(30, 'live');

    byId(element, 'mode-all')!.click();
    await settle(fixture);
    expect(api.getStats).toHaveBeenLastCalledWith(30, null);
  });

  it('une erreur de lecture : le message et « Réessayer », qui relit la période', async () => {
    const failing = vi.fn()
      .mockRejectedValueOnce({ status: 500, code: 'common.unexpected', traceId: 'trace-9' })
      .mockImplementation((days: number) => Promise.resolve(stats({ days })));
    const { fixture, element } = await setup(fakeStatsApi({ getStats: failing }));

    expect(element.querySelector('app-error-message')?.textContent).toContain('trace-9');
    byId(element, 'admin-retry')!.click();
    await settle(fixture);

    expect(failing).toHaveBeenCalledTimes(2);
    expect(element.querySelector('app-error-message')).toBeNull();
  });
});

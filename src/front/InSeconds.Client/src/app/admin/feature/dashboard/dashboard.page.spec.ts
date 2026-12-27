import { HttpErrorResponse } from '@angular/common/http';
import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ClipboardService } from '../../../core/clipboard/clipboard.service';
import { SessionStore } from '../../../core/session/session.store';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import { DashboardStore } from '../../data-access/dashboard.store';
import {
  FakeChallengesApi, challengePlayer, challengeStats, challengeTrack, fakeChallengesApi, provideChallengesApiFake, statsPage,
} from '../../data-access/testing/fake-challenges-api';
import {
  FakeDashboardApi, dashboard, fakeDashboardApi, provideDashboardApiFake,
} from '../../data-access/testing/fake-dashboard-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import {
  FakeTodayRepairApi, fakeTodayRepairApi, provideTodayRepairApiFake,
} from '../../data-access/testing/fake-today-repair-api';
import { Dashboard } from '../../domain/dashboard';
import { DashboardActivityComponent } from '../../ui/dashboard/dashboard-activity/dashboard-activity.component';
import { DashboardPage } from './dashboard.page';

describe('DashboardPage', () => {
  let api: FakeDashboardApi;
  let challenges: FakeChallengesApi;
  let repairApi: FakeTodayRepairApi;
  let confirm: ReturnType<typeof vi.fn>;
  let router: { navigate: ReturnType<typeof vi.fn> };
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const october5 = challengeStats({
    id: 5, date: '2026-10-05',
    players: [challengePlayer({ playerId: 'p1', pseudo: 'Alice' }), challengePlayer({ playerId: 'p2', pseudo: null })],
    tracks: [challengeTrack({ position: 1, artist: 'Eminem', title: 'Lose Yourself' })],
  });

  async function render(options: { api?: Partial<FakeDashboardApi>; wide?: boolean; query?: Record<string, string>; stalled?: boolean; stats?: ReturnType<typeof challengeStats>[]; months?: string[]; youId?: string } = {}) {
    api = fakeDashboardApi(options.api);
    challenges = fakeChallengesApi({ loadStats: options.stalled ? vi.fn(() => new Promise<never>(() => undefined)) : vi.fn(async () => statsPage(options.stats ?? [october5], options.months ? { months: options.months, totalCount: 2 } : {})) });
    repairApi = fakeTodayRepairApi();
    confirm = vi.fn(async () => true);
    router = { navigate: vi.fn(async () => true) };
    queryParams = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideDashboardApiFake(api),
        provideChallengesApiFake(challenges),
        provideTodayRepairApiFake(repairApi),
        { provide: ClipboardService, useValue: { copy: vi.fn(async () => true) } },
        { provide: ModalService, useValue: { open: vi.fn(), confirm } },
        { provide: WIDE_SCREEN, useValue: signal(options.wide ?? false) },
        ...(options.youId ? [{ provide: SessionStore, useValue: { player: () => ({ id: options.youId }) } }] : []),
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: queryParams.value }, queryParamMap: queryParams } },
      ],
    });
    const wide = TestBed.inject(WIDE_SCREEN) as WritableSignal<boolean>;
    const fixture = TestBed.createComponent(DashboardPage);
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const detect = async () => {
      await fixture.whenStable();
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      fixture.detectChanges();
    };
    return { fixture, element, detect, wide, store: fixture.debugElement.injector.get(DashboardStore) };
  }

  const buttons = (element: HTMLElement) => Array.from(element.querySelectorAll('button'));
  const byTestId = (element: HTMLElement, id: string) => element.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  it('réparer le défi du jour : lu à l\'ouverture, mais jamais offert sur un jour qui n\'est pas aujourd\'hui', async () => {
    const { element, detect } = await render();

    expect(repairApi.load).toHaveBeenCalledTimes(1);
    byTestId(element, 'day-actions-toggle')!.click();
    await detect();
    expect(byTestId(element, 'recompute-all-link')).not.toBeNull();
    expect(byTestId(element, 'repair-regenerate')).toBeNull();
    expect(byTestId(element, 'repair-generate')).toBeNull();
  });

  it('remplacer un morceau confirmé : l\'action part avec la position, puis l\'écran relit (défi, jour, état)', async () => {
    const { fixture, detect } = await render();
    const page = fixture.componentInstance as unknown as { requestReplace(position: number): Promise<void> };
    const loads = { dashboard: api.getDashboard.mock.calls.length, stats: challenges.loadStats.mock.calls.length, repair: repairApi.load.mock.calls.length };

    await page.requestReplace(2);
    await detect();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(repairApi.replaceTrack).toHaveBeenCalledWith(2);
    expect(api.getDashboard.mock.calls.length).toBeGreaterThan(loads.dashboard);
    expect(challenges.loadStats.mock.calls.length).toBeGreaterThan(loads.stats);
    expect(repairApi.load.mock.calls.length).toBeGreaterThan(loads.repair);
  });

  it('une confirmation refusée ne lance rien', async () => {
    const { fixture } = await render();
    confirm.mockResolvedValueOnce(false);
    const page = fixture.componentInstance as unknown as { requestRepair(action: 'generate' | 'regenerate'): Promise<void> };

    await page.requestRepair('regenerate');

    expect(repairApi.regenerate).not.toHaveBeenCalled();
    expect(repairApi.generate).not.toHaveBeenCalled();
  });

  it('refaire tout le défi confirmé : l\'action part, un refus du serveur s\'affiche avec son message', async () => {
    const { fixture, element, detect } = await render();
    repairApi.regenerate.mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: { code: 'daily.repair_sessions_started' } }));
    const page = fixture.componentInstance as unknown as { requestRepair(action: 'generate' | 'regenerate'): Promise<void> };

    await page.requestRepair('regenerate');
    await detect();

    expect(repairApi.regenerate).toHaveBeenCalledTimes(1);
    expect(byTestId(element, 'repair-error')?.textContent).toContain('errors.daily.repair_sessions_started');
  });

  it('charge le tableau de bord et les défis à l\'ouverture, une seule fois, sans jour', async () => {
    await render();

    expect(api.getDashboard).toHaveBeenCalledTimes(1);
    expect(api.getDashboard).toHaveBeenCalledWith(undefined);
    expect(challenges.loadStats).toHaveBeenCalledTimes(1);
  });

  it('la carte du jour : le jour, les trois tuiles, et leur détail déplié d\'office sur PC, qui se replie au clic', async () => {
    const { element, detect } = await render({ wide: true });

    expect(byTestId(element, 'dashboard-selected-day')?.textContent).toContain('lundi 5 octobre');
    expect(byTestId(element, 'kpi-completed')?.textContent).toContain('4');
    expect(byTestId(element, 'kpi-new')?.textContent).toContain('2');
    expect(byTestId(element, 'kpi-median')?.textContent).toContain('4,200');
    const details = byTestId(element, 'kpi-details')?.textContent ?? '';
    expect(details).toContain('admin.dashboard.accountCreated');
    expect(byTestId(element, 'day-funnel')).not.toBeNull();
    byTestId(element, 'kpi-toggle')!.click();
    await detect();
    expect(byTestId(element, 'kpi-details')).toBeNull();
  });

  it('les joueurs du jour tous modes d\'abord, même un jour sans défi', async () => {
    const { element } = await render({ api: { getDashboard: vi.fn(async () => dashboard({ kpis: null })) } });
    expect(byTestId(element, 'day-players-total')?.textContent).toContain('9');
    expect(byTestId(element, 'day-mode-playlists')?.textContent).toContain('3');
  });

  it('téléphone : le détail des chiffres est replié, et se déplie au clic', async () => {
    const { element, detect } = await render();
    expect(byTestId(element, 'kpi-completed')).not.toBeNull();
    expect(byTestId(element, 'kpi-details')).toBeNull();

    byTestId(element, 'kpi-toggle')!.click();
    await detect();

    expect(byTestId(element, 'kpi-details')).not.toBeNull();
  });

  it('le détail du jour : les arrivés par source, les habitués et les nouveaux parmi ceux qui ont fini', async () => {
    const { element } = await render({ wide: true });

    const arrivals = byTestId(element, 'kpi-arrivals')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(arrivals).toContain('admin.dashboard.arrived');
    expect(arrivals).toContain('2 admin.sources.instagram · 1 admin.sources.direct');
    // 4 ont fini, dont 1 pour la première fois.
    const loyalty = byTestId(element, 'kpi-loyalty')?.textContent?.replace(/\s+/g, ' ') ?? '';
    expect(loyalty).toContain('3 admin.dashboard.regulars · 1 admin.dashboard.newcomer');
  });

  it('l\'égaliseur des scores du jour sur PC seulement, en tête de la colonne de droite comme dans l\'onglet Défis', async () => {
    expect(byTestId((await render()).element, 'challenge-score-chart')).toBeNull();
    TestBed.resetTestingModule();
    const { element } = await render({ wide: true });
    const detail = byTestId(element, 'day-detail')!;
    expect(detail.firstElementChild?.tagName).toBe('APP-CHALLENGE-SCORE-CHART');
    expect(detail.querySelector('[data-testid="day-players"]')?.textContent).toContain('Alice');
    expect(byTestId(element, 'day-card')?.querySelector('[data-testid="challenge-score-chart"]')).toBeNull();
  });

  it('les joueurs du jour sous les chiffres, puis l\'activité ; les totaux de joueurs et le tableau du mois ne sont plus ici (Audience, Défi)', async () => {
    const { element } = await render();

    expect(byTestId(element, 'day-players')?.textContent).toContain('Alice');
    expect(byTestId(element, 'dashboard-activity')?.querySelector('canvas[role="img"]')).not.toBeNull();
    expect(byTestId(element, 'dashboard-totals')).toBeNull();
    expect(byTestId(element, 'month-challenges')).toBeNull();
  });

  it('téléphone : les morceaux du jour sont repliés sous la carte, et se déplient', async () => {
    const { element, detect } = await render();
    expect(byTestId(element, 'day-tracks')).toBeNull();

    byTestId(element, 'day-tracks-toggle')!.click();
    await detect();

    expect(byTestId(element, 'day-card')?.querySelector('[data-testid="day-tracks"]')?.textContent).toContain('Eminem');
  });

  it('PC : les morceaux du jour dépliés d\'office dans la colonne de droite, et se replient', async () => {
    const { element, detect } = await render({ wide: true });

    expect(byTestId(element, 'day-card')?.querySelector('[data-testid="day-tracks"]')).toBeNull();
    expect(byTestId(element, 'day-detail')?.querySelector('[data-testid="day-tracks"]')?.textContent).toContain('Eminem');

    byTestId(element, 'day-tracks-toggle')!.click();
    await detect();

    expect(byTestId(element, 'day-tracks')).toBeNull();
  });

  it('les morceaux du jour reprennent le réglage d\'office de la mise en page quand elle change, et un clic tient entre deux changements', async () => {
    const { element, detect, wide } = await render();
    expect(byTestId(element, 'day-tracks')).toBeNull();

    wide.set(true);
    await detect();
    expect(byTestId(element, 'day-tracks')).not.toBeNull();

    byTestId(element, 'day-tracks-toggle')!.click();
    await detect();
    expect(byTestId(element, 'day-tracks')).toBeNull();

    wide.set(false);
    await detect();
    expect(byTestId(element, 'day-tracks')).toBeNull();
  });

  describe('détail du défi : état d\'office du défi du jour', () => {
    const today = new Date().toISOString().slice(0, 10);

    async function renderToday(status: string | null, wide: boolean) {
      const stats = { ...challengeStats({ date: today }), players: status === null ? [] : [challengePlayer({ playerId: 'me', status })] };
      return render({
        wide, youId: 'me', stats: [stats],
        api: { getDashboard: vi.fn(async () => dashboard({ kpis: { ...dashboard().kpis!, day: today } })) },
      });
    }

    it.each([[null, true, false], ['InProgress', true, false], ['Abandoned', true, false], ['Completed', true, true], ['Completed', false, true], [null, false, false]])(
      'statut %s, PC %s : ouvert = %s', async (status, wide, open) => {
        const { element } = await renderToday(status, wide);

        expect(byTestId(element, 'day-tracks') !== null).toBe(open);
      });
  });

  it('un jour passé garde le réglage d\'office de la mise en page (ouvert sur PC, replié sur téléphone), même sans partie de l\'admin', async () => {
    expect(byTestId((await render({ wide: true, youId: 'me' })).element, 'day-tracks')).not.toBeNull();
    TestBed.resetTestingModule();
    expect(byTestId((await render({ youId: 'me' })).element, 'day-tracks')).toBeNull();
  });

  it('un jour sans défi affiche le message à la place des chiffres', async () => {
    const { element } = await render({ api: { getDashboard: vi.fn(async () => dashboard({ kpis: null })) } });

    expect(element.textContent).toContain('admin.dashboard.noChallengeForDay');
    expect(byTestId(element, 'kpi-completed')).toBeNull();
  });

  it('le jour vit dans l\'adresse : ?jour= est lu au chargement sans réécrire l\'adresse', async () => {
    await render({ query: { jour: '2026-10-04' } });

    expect(api.getDashboard).toHaveBeenCalledWith('2026-10-04');
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('un jour que l\'adresse ne dit pas est écrit sans empiler l\'historique', async () => {
    await render();

    expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { jour: '2026-10-05' }, replaceUrl: true }));
  });

  it('un changement d\'adresse (Retour) relit le jour demandé', async () => {
    const { detect } = await render({ query: { jour: '2026-10-05' } });

    queryParams.next(convertToParamMap({ jour: '2026-10-04' }));
    await detect();

    expect(api.getDashboard).toHaveBeenLastCalledWith('2026-10-04');
  });

  it('un ?jour= mal formé est ignoré', async () => {
    await render({ query: { jour: 'hier' } });

    expect(api.getDashboard).toHaveBeenCalledWith(undefined);
  });

  it('la flèche « précédent » empile l\'adresse du jour précédent', async () => {
    const { element } = await render({ query: { jour: '2026-10-05' } });

    buttons(element).find(b => b.textContent?.trim() === '‹')!.click();

    expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { jour: '2026-10-04' }, replaceUrl: false }));
  });

  it('un clic sur une barre empile l\'adresse de ce jour', async () => {
    const { fixture } = await render({ query: { jour: '2026-10-05' } });

    const activity = fixture.debugElement.query(By.directive(DashboardActivityComponent)).componentInstance as DashboardActivityComponent;
    activity.daySelected.emit('2026-10-04');

    expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { jour: '2026-10-04' }, replaceUrl: false }));
  });

  it('sans activité sur la période, le graphique est remplacé par un message', async () => {
    const empty: Dashboard = dashboard({ activity: [{ day: '2026-10-05', playerCount: 0 }] });
    const { element } = await render({ api: { getDashboard: vi.fn(async () => empty) } });

    expect(element.textContent).toContain('admin.dashboard.noCompletedInPeriod');
    expect(byTestId(element, 'dashboard-activity')?.querySelector('canvas')).toBeNull();
  });

  it('affiche l\'erreur de chargement avec son code', async () => {
    const { element } = await render({
      api: { getDashboard: vi.fn(() => Promise.reject({ status: 500, code: 'common.unexpected', traceId: 'trace-1' })) },
    });

    expect(element.querySelector('app-error-message')?.textContent).toContain('errors.common.unexpected');
    expect(element.querySelector('app-error-message')?.textContent).toContain('trace-1');
  });

  it('« Réessayer » relit le tableau de bord', async () => {
    const getDashboard = vi.fn(() => Promise.reject({ status: 500, code: 'common.unexpected', traceId: 'trace-1' }));
    const { fixture, element } = await render({ api: { getDashboard } });
    const before = getDashboard.mock.calls.length;

    (element.querySelector('[data-testid="admin-retry"]') as HTMLElement).click();
    await fixture.whenStable();

    expect(getDashboard.mock.calls.length).toBeGreaterThan(before);
  });
  describe('défis du mois, calendrier et recalcul', () => {
    const frozen = (overrides = {}) => challengeStats({
      id: 5, date: '2026-10-05', canRecompute: true, computedAt: '2026-10-07T08:05:00Z', players: october5.players, tracks: october5.tracks, ...overrides,
    });

    it('un clic sur la date ouvre le calendrier, un jour qui a un défi le sélectionne et le referme', async () => {
      const { element, detect } = await render();
      expect(byTestId(element, 'day-calendar')).toBeNull();

      byTestId(element, 'day-picker-toggle')!.click();
      await detect();
      expect(byTestId(element, 'day-calendar')).not.toBeNull();
      const days = Array.from(element.querySelectorAll<HTMLElement>('[data-testid="calendar-day"]'));
      expect(days).toHaveLength(31);

      days[3].click();
      await detect();

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { jour: '2026-10-04' }, replaceUrl: false }));
      expect(byTestId(element, 'day-calendar')).toBeNull();
    });

    const openMenu = async (element: HTMLElement, detect: () => Promise<void>) => {
      byTestId(element, 'day-actions-toggle')!.click();
      await detect();
    };

    it('un jour figé : les chiffres sont ceux de la photo, pas ceux du direct (un effacement RGPD ne les fait pas diverger)', async () => {
      const { element } = await render({ wide: true, stats: [frozen({ playerCount: 9, abandonedCount: 2, expiredCount: 1, scoreMedian: 3000 })] });

      expect(byTestId(element, 'kpi-completed')?.textContent).toContain('9');
      expect(byTestId(element, 'funnel-started')?.textContent?.trim()).toBe('12');
      expect(byTestId(element, 'funnel-abandoned')?.textContent).toContain('2');
    });

    it('un jour figé dont la photo n\'est pas arrivée : pas de chiffres du direct en attendant', async () => {
      const { element } = await render({ wide: true, stalled: true });

      expect(byTestId(element, 'day-photo-loading')).not.toBeNull();
      expect(byTestId(element, 'kpi-completed')).toBeNull();
    });

    it('la carte « Demain » n est plus sur Jour (elle est dans le rail de Système)', async () => {
      const { element } = await render();

      expect(byTestId(element, 'tomorrow-readiness')).toBeNull();
    });

    it('un jour figé : la date du calcul sous le détail ; « Recalculer » est dans le menu ⋯, avec confirmation avant le recalcul', async () => {
      const { element, detect } = await render({ wide: true, stats: [frozen()] });
      expect(byTestId(element, 'kpi-frozen')?.textContent).toContain('admin.dashboard.frozenAt');
      expect(byTestId(element, 'recompute-link')).toBeNull();

      await openMenu(element, detect);
      byTestId(element, 'recompute-link')!.click();
      await detect();
      expect(byTestId(element, 'recompute-confirm')).not.toBeNull();
      expect(challenges.recompute).not.toHaveBeenCalled();

      byTestId(element, 'recompute-no')!.click();
      await detect();
      expect(byTestId(element, 'recompute-confirm')).toBeNull();
      expect(challenges.recompute).not.toHaveBeenCalled();

      byTestId(element, 'recompute-link')!.click();
      await detect();
      byTestId(element, 'recompute-yes')!.click();
      await detect();
      expect(challenges.recompute).toHaveBeenCalledWith('2026-10-05');
      // Les chiffres du jour viennent de la photo figée : l'accueil est relu après le recalcul.
      expect(api.getDashboard).toHaveBeenCalledTimes(2);
      expect(api.getDashboard).toHaveBeenLastCalledWith('2026-10-05');
    });

    it('« Tout recalculer » : confirmation, puis le recalcul global, et les défis comme l\'accueil sont relus', async () => {
      const { element, detect } = await render({ wide: true, stats: [frozen()] });
      challenges.recomputeAll.mockResolvedValue({ recomputed: 3, failed: ['2026-10-02'] });

      await openMenu(element, detect);
      byTestId(element, 'recompute-all-link')!.click();
      await detect();
      expect(byTestId(element, 'recompute-all-confirm')).not.toBeNull();
      expect(challenges.recomputeAll).not.toHaveBeenCalled();

      byTestId(element, 'recompute-all-yes')!.click();
      await detect();

      expect(challenges.recomputeAll).toHaveBeenCalledTimes(1);
      expect(challenges.recompute).not.toHaveBeenCalled();
      expect(byTestId(element, 'recompute-all-result')?.textContent).toContain('admin.challenges.recomputeAllDone');
      expect(byTestId(element, 'recompute-all-failed-days')).not.toBeNull();
      // Même avec un jour en échec, les autres sont refaits : les défis et l'accueil sont relus.
      expect(challenges.loadStats).toHaveBeenCalledTimes(2);
      expect(api.getDashboard).toHaveBeenCalledTimes(2);
      expect(api.getDashboard).toHaveBeenLastCalledWith('2026-10-05');
    });

    it('« Tout recalculer » refusé (déjà en cours) : l\'erreur s\'affiche et rien n\'est relu', async () => {
      const { element, detect } = await render({ wide: true, stats: [frozen()] });
      challenges.recomputeAll.mockRejectedValue(problem(409, 'admin.recompute_in_progress'));

      await openMenu(element, detect);
      byTestId(element, 'recompute-all-link')!.click();
      await detect();
      byTestId(element, 'recompute-all-yes')!.click();
      await detect();

      expect(byTestId(element, 'recompute-all-error')?.textContent).toContain('errors.admin.recompute_in_progress');
      expect(byTestId(element, 'recompute-all-result')).toBeNull();
      expect(challenges.loadStats).toHaveBeenCalledTimes(1);
      expect(api.getDashboard).toHaveBeenCalledTimes(1);
    });

    it('la veille et le jour même : « Recalculer ce jour » est grisé, avec sa raison écrite', async () => {
      const { element, detect } = await render({ wide: true });

      expect(byTestId(element, 'kpi-frozen')?.textContent).toContain('admin.dashboard.live');
      await openMenu(element, detect);
      expect((byTestId(element, 'recompute-link') as HTMLButtonElement).disabled).toBe(true);
      expect(byTestId(element, 'recompute-disabled-reason')).not.toBeNull();
    });

    it('un jour de plus de 30 défis : le mois du jour est lu à la demande', async () => {
      const { detect } = await render({ query: { jour: '2026-09-12' }, stats: [october5], months: ['2026-10', '2026-09'] });
      await detect();

      expect(challenges.loadStats).toHaveBeenCalledWith('2026-09');
    });
  });
});

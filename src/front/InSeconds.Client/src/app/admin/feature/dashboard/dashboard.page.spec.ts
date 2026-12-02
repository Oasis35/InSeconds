import { WritableSignal, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { BehaviorSubject } from 'rxjs';
import { ClipboardService } from '../../../core/clipboard/clipboard.service';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import { DashboardStore } from '../../data-access/dashboard.store';
import { SystemStore } from '../../data-access/system.store';
import {
  FakeChallengesApi, challengePlayer, challengeStats, challengeTrack, fakeChallengesApi, provideChallengesApiFake, statsPage,
} from '../../data-access/testing/fake-challenges-api';
import {
  FakeDashboardApi, dashboard, fakeDashboardApi, provideDashboardApiFake,
} from '../../data-access/testing/fake-dashboard-api';
import { problem } from '../../data-access/testing/fake-catalogue-api';
import { Dashboard } from '../../domain/dashboard';
import { NextChallenge } from '../../domain/system';
import { DashboardPage } from './dashboard.page';

describe('DashboardPage', () => {
  let api: FakeDashboardApi;
  let challenges: FakeChallengesApi;
  let router: { navigate: ReturnType<typeof vi.fn> };
  let queryParams: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const october5 = challengeStats({
    id: 5, date: '2026-10-05',
    players: [challengePlayer({ playerId: 'p1', pseudo: 'Alice' }), challengePlayer({ playerId: 'p2', pseudo: null })],
    tracks: [challengeTrack({ position: 1, artist: 'Eminem', title: 'Lose Yourself' })],
  });

  async function render(options: { api?: Partial<FakeDashboardApi>; wide?: boolean; query?: Record<string, string>; next?: NextChallenge | null; stalled?: boolean; stats?: ReturnType<typeof challengeStats>[]; months?: string[] } = {}) {
    api = fakeDashboardApi(options.api);
    challenges = fakeChallengesApi({ loadStats: options.stalled ? vi.fn(() => new Promise<never>(() => undefined)) : vi.fn(async () => statsPage(options.stats ?? [october5], options.months ? { months: options.months, totalCount: 2 } : {})) });
    router = { navigate: vi.fn(async () => true) };
    queryParams = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideDashboardApiFake(api),
        provideChallengesApiFake(challenges),
        { provide: ClipboardService, useValue: { copy: vi.fn(async () => true) } },
        { provide: ModalService, useValue: { open: vi.fn() } },
        { provide: WIDE_SCREEN, useValue: signal(options.wide ?? false) },
        { provide: Router, useValue: router },
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: queryParams.value }, queryParamMap: queryParams } },
        { provide: SystemStore, useValue: { nextChallenge: signal(options.next ?? null), lastRuns: signal(null) } },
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

  it('les joueurs du jour sous les chiffres, puis l\'activité ; les totaux de joueurs et le tableau du mois ne sont plus ici (Audience, Jeu)', async () => {
    const { element } = await render();

    expect(byTestId(element, 'day-players')?.textContent).toContain('Alice');
    expect(element.querySelectorAll('[data-testid="dashboard-activity-bar"]')).toHaveLength(2);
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
    const { element } = await render({ query: { jour: '2026-10-05' } });

    (element.querySelectorAll('[data-testid="dashboard-activity-bar"]')[0] as HTMLButtonElement).click();

    expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { jour: '2026-10-04' }, replaceUrl: false }));
  });

  it('sans activité sur la période, le graphique est remplacé par un message', async () => {
    const empty: Dashboard = dashboard({ activity: [{ day: '2026-10-05', playerCount: 0 }] });
    const { element } = await render({ api: { getDashboard: vi.fn(async () => empty) } });

    expect(element.textContent).toContain('admin.dashboard.noCompletedInPeriod');
    expect(element.querySelector('[data-testid="dashboard-activity-bar"]')).toBeNull();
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
      expect(days.map(d => d.textContent?.trim())).toEqual(['2', '4', '5']);

      days[1].click();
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

    it('demain : la marge du défi, et des liens vers À valider et Morceaux quand elle est faible', async () => {
      const ready = await render({ next: { date: '2026-10-06', eligibleCount: 40, requiredCount: 5, generated: false } });
      expect(byTestId(ready.element, 'tomorrow-readiness')?.getAttribute('data-kind')).toBe('ready');
      expect(byTestId(ready.element, 'tomorrow-actions')).toBeNull();

      TestBed.resetTestingModule();
      const low = await render({ next: { date: '2026-10-06', eligibleCount: 7, requiredCount: 5, generated: false } });
      expect(byTestId(low.element, 'tomorrow-readiness')?.getAttribute('data-kind')).toBe('low');
      expect(byTestId(low.element, 'tomorrow-link-candidates')).not.toBeNull();
      expect(byTestId(low.element, 'tomorrow-link-pool')).not.toBeNull();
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

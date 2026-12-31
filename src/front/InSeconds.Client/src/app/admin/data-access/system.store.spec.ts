import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HealthService } from '../../core/health/health.service';
import { JobLastRun } from '../domain/job';
import { FRONT_BUILD, FrontBuild, SystemStore } from './system.store';
import { fakeJobsApi, provideJobsApiFake } from './testing/fake-jobs-api';
import { FakeNotificationRunsApi, MORNING, fakeNotificationRunsApi, notificationRun, provideNotificationRunsApiFake } from './testing/fake-notification-runs-api';
import { FAKE_SYSTEM_INFO, FakeGithubCiApi, FakeSystemApi, fakeGithubCiApi, fakeSystemApi, provideSystemApisFake } from './testing/fake-system-apis';

const COMMIT = FAKE_SYSTEM_INFO.commit as string;
const NIGHT_JOBS = [
  'catalogue-refresh', 'daily-generate-challenge', 'daily-close-day', 'catalogue-purge-suggestion-index', 'players-purge-expired-tokens',
  'playlists-purge-challenges', 'live-purge-answers', 'catalogue-youtube-clips',
];

/** Les tâches de la nuit, réussies cette nuit (avant la lecture figée à 09 h 30) ; `skip` en retire. */
function freshRuns(...skip: string[]): JobLastRun[] {
  return NIGHT_JOBS.filter(id => !skip.includes(id))
    .map(id => ({ id, state: 'succeeded' as const, at: '2026-11-04T00:05:00Z', result: null, errorCode: null, retryAt: null, nextRunAt: null }));
}

describe('SystemStore', () => {
  let system: FakeSystemApi;
  let github: FakeGithubCiApi;
  const health = { state: signal<'loading' | 'ok' | 'ko'>('ok'), latencyMs: signal<number | null>(38) };

  // L'âge de la sauvegarde et du contrôle de restauration se juge à l'heure de lecture : on la fige au lendemain matin des
  // dates de FAKE_SYSTEM_INFO, sinon les tests changent de résultat avec le jour où ils tournent.
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-04T09:30:00Z') }));
  afterEach(() => vi.useRealTimers());

  async function create(options: {
    build?: Partial<FrontBuild>; system?: Partial<FakeSystemApi>; github?: Partial<FakeGithubCiApi>; runs?: JobLastRun[];
    notifications?: Partial<FakeNotificationRunsApi>;
  } = {}) {
    system = fakeSystemApi(options.system);
    github = fakeGithubCiApi(options.github);
    TestBed.configureTestingModule({
      providers: [
        SystemStore,
        provideSystemApisFake(system, github),
        provideJobsApiFake(fakeJobsApi({ getLastRuns: vi.fn(() => Promise.resolve(options.runs ?? freshRuns())) })),
        provideNotificationRunsApiFake(fakeNotificationRunsApi(options.notifications)),
        { provide: HealthService, useValue: health },
        { provide: FRONT_BUILD, useValue: { deployedAt: '2026-11-04T09:12:00Z', commit: COMMIT, branch: 'main', ...options.build } },
      ],
    });
    const store = TestBed.inject(SystemStore);
    await store.load();
    return store;
  }

  it('un passage des notifications en échec alerte là où l\'app est déployée, et la relance relue lève l\'alerte', async () => {
    const failed = { passes: [MORNING], nextRunAt: null, runs: [notificationRun({ state: 'failed', totals: null })] };
    const getHistory = vi.fn(async () => failed);
    const store = await create({ notifications: { getHistory } });
    expect(store.alertList()).toEqual([{ key: 'notificationsFailed', name: MORNING.name }]);

    getHistory.mockResolvedValue({ ...failed, runs: [notificationRun({ id: '2', manual: true }), ...failed.runs] });
    await store.loadNotifications();
    expect(store.alerts()).toBe(0);
  });

  it('build local : aucune alerte de notifications ; une lecture en échec rend le nombre d\'alertes inconnu', async () => {
    const local = await create({
      build: { branch: null }, notifications: { getHistory: vi.fn(async () => ({ passes: [{ ...MORNING, missedAt: '2026-11-04T08:00:00Z' }], runs: [], nextRunAt: null })) },
    });
    expect(local.alerts()).toBe(0);

    TestBed.resetTestingModule();
    const unread = await create({ notifications: { getHistory: vi.fn(() => Promise.reject(new Error('panne'))) } });
    expect(unread.notificationsFailed()).toBe(true);
    expect(unread.readFailed()).toBe(true);
  });

  it('lit l\'API, les tâches et la CI des deux branches ; tout est à jour, aucune alerte', async () => {
    const store = await create();

    expect(store.info()).toEqual(FAKE_SYSTEM_INFO);
    expect(github.latestRun.mock.calls.map(c => c[0])).toEqual(['main', 'env/staging']);
    expect(store.branchHead()).toBe(COMMIT);
    expect(store.verdict()).toBe('aligned');
    expect(store.jobs()?.map(j => j.id)).toHaveLength(8);
    expect(store.catalogue()).toEqual({ missingPreviewCount: 0, missingWaveformCount: 0 });
    expect(store.nextChallengeState()).toEqual({ kind: 'ready', eligibleCount: 212, generated: false });
    expect(store.alerts()).toBe(0);
  });

  it('« Demain » : prêt avec sa marge, jamais lu : null', async () => {
    expect((await create()).tomorrow()).toEqual({ kind: 'ready', margin: 207, requiredCount: 5 });
    TestBed.resetTestingModule();
    expect((await create({ system: { getNextChallenge: vi.fn(() => Promise.reject(new Error('boom'))) } })).tomorrow()).toBeNull();
  });

  it('pas assez de morceaux pour le défi de demain : une alerte', async () => {
    const store = await create({
      system: { getNextChallenge: vi.fn(() => Promise.resolve({ date: '2026-11-05', eligibleCount: 2, requiredCount: 5, generated: false })) },
    });

    expect(store.nextChallengeState()?.kind).toBe('insufficient');
    expect(store.alerts()).toBe(1);
  });

  it('le pool et le défi de demain illisibles : ni bloc ni ligne, le reste se lit', async () => {
    const store = await create({
      system: { getCatalogueHealth: vi.fn(() => Promise.reject(new Error('500'))), getNextChallenge: vi.fn(() => Promise.reject(new Error('500'))) },
    });

    expect(store.catalogue()).toBeNull();
    expect(store.nextChallengeState()).toBeNull();
    expect(store.info()).toEqual(FAKE_SYSTEM_INFO);
  });

  it('la branche a un commit plus récent, CI finie : en retard, une alerte', async () => {
    const store = await create({
      github: { latestRun: vi.fn(branch => Promise.resolve({ branch, headSha: 'ffffffff', state: 'success' as const, url: '' })) },
    });

    expect(store.verdict()).toBe('pending');
    expect(store.alerts()).toBe(1);
  });

  it('la branche a un commit plus récent dont la CI tourne : déploiement en cours, pas une alerte', async () => {
    const store = await create({
      github: { latestRun: vi.fn(branch => Promise.resolve({ branch, headSha: 'ffffffff', state: 'running' as const, url: '' })) },
    });

    expect(store.verdict()).toBe('deploying');
    expect(store.alerts()).toBe(0);
  });

  it('front et API de deux commits différents : désalignés', async () => {
    const store = await create({ build: { commit: '0000000' } });

    expect(store.verdict()).toBe('mismatch');
  });

  it('un contrôle de restauration en échec : son état et une alerte', async () => {
    const restoreTestFailure = { at: '2026-11-04T04:01:00Z', step: 'freshness', message: 'aucune sauvegarde dans daily/ sur R2.' };
    const store = await create({ system: { getInfo: vi.fn(() => Promise.resolve({ ...FAKE_SYSTEM_INFO, restoreTestFailure })) } });

    expect(store.restoreTest()).toBe('failed');
    expect(store.backup()).not.toBe('failed');
    expect(store.alerts()).toBeGreaterThanOrEqual(1);
  });

  it('une veille en échec, ou pas passée depuis plus de 8 jours, alerte', async () => {
    const run = (at: string, state: 'success' | 'failure') => vi.fn(() => Promise.resolve({ at, state, url: '' }));
    const failed = await create({ github: { latestWatch: run('2026-11-02T06:01:00Z', 'failure') } });
    expect(failed.watch()?.state).toBe('failure');
    expect(failed.alertList()).toEqual([{ key: 'watchFailure' }]);
    TestBed.resetTestingModule();

    const old = await create({ github: { latestWatch: run('2026-10-20T06:01:00Z', 'success') } });
    expect(old.alertList()).toEqual([{ key: 'watchStale' }]);
  });

  it('une tâche en échec et une CI rouge comptent chacune une alerte', async () => {
    const failed: JobLastRun = { id: 'daily-close-day', state: 'failed', at: '2026-11-04T00:05:00Z', result: null, errorCode: null, retryAt: null, nextRunAt: null };
    const store = await create({
      runs: [...freshRuns('daily-close-day'), failed],
      github: { latestRun: vi.fn(branch => Promise.resolve({ branch, headSha: COMMIT, state: branch === 'main' ? 'success' as const : 'failure' as const, url: '' })) },
    });

    expect(store.alerts()).toBe(2);
  });

  it('en prod, une sauvegarde jamais réussie et un contrôle jamais réussi alertent ; au staging, jamais', async () => {
    const never = { ...FAKE_SYSTEM_INFO, lastBackupAt: null, lastRestoreTestAt: null };
    const prod = await create({ system: { getInfo: vi.fn(() => Promise.resolve(never)) } });

    expect(prod.backupExpected()).toBe(true);
    expect(prod.alertList().map(a => a.key)).toEqual(['backupNever', 'restoreNever']);
    expect(prod.alerts()).toBe(2);
    TestBed.resetTestingModule();

    const staging = await create({
      build: { branch: 'env/staging' }, system: { getInfo: vi.fn(() => Promise.resolve(never)) },
      github: { latestRun: vi.fn(branch => Promise.resolve({ branch, headSha: COMMIT, state: 'success' as const, url: '' })) },
      runs: freshRuns('catalogue-refresh', 'catalogue-youtube-clips'),
    });
    expect(staging.backupExpected()).toBe(false);
    expect(staging.alerts()).toBe(0);
  });

  it('une lecture de l\'API en échec ne fait pas croire à une sauvegarde manquante', async () => {
    const store = await create({ system: { getInfo: vi.fn(() => Promise.reject(new Error('500'))) } });

    expect(store.backupExpected()).toBe(false);
    expect(store.alertList().map(a => a.key)).not.toContain('backupNever');
  });

  it('une tâche de la nuit pas relancée dans sa fenêtre alerte, avec son nom', async () => {
    const store = await create({ runs: freshRuns('daily-close-day') });

    expect(store.jobs()?.find(j => j.id === 'daily-close-day')?.tone).toBe('late');
    expect(store.alertList()).toEqual([{ key: 'jobLate', subject: 'daily-close-day' }]);
  });

  it('au staging, catalogue-refresh et catalogue-youtube-clips ne tournent pas : son absence n\'alerte pas', async () => {
    const store = await create({
      build: { branch: 'env/staging' }, runs: freshRuns('catalogue-refresh', 'catalogue-youtube-clips'),
      github: { latestRun: vi.fn(branch => Promise.resolve({ branch, headSha: COMMIT, state: 'success' as const, url: '' })) },
    });

    expect(store.jobs()?.find(j => j.id === 'catalogue-refresh')?.tone).toBe('none');
    expect(store.alerts()).toBe(0);
  });

  it('une lecture en échec n\'empêche pas les autres', async () => {
    const store = await create({ system: { getInfo: vi.fn(() => Promise.reject(new Error('500'))) } });

    expect(store.infoFailed()).toBe(true);
    expect(store.verdict()).toBe('unknown');
    expect(store.ciRuns().every(c => c.run !== null)).toBe(true);
  });

  it("dit que le nombre d'alertes n'est pas fondé quand l'état de l'API ou les tâches n'ont pas pu être lus : un faux « 0 »", async () => {
    const whole = await create();
    expect(whole.readFailed()).toBe(false);
    TestBed.resetTestingModule();

    const noInfo = await create({ system: { getInfo: vi.fn(() => Promise.reject(new Error('500'))) } });
    expect(noInfo.readFailed()).toBe(true);
    TestBed.resetTestingModule();

    const noRuns = await create();
    expect(noRuns.readFailed()).toBe(false);
    TestBed.resetTestingModule();
    const failingRuns = vi.fn(() => Promise.reject(new Error('500')));
    TestBed.configureTestingModule({
      providers: [
        SystemStore,
        provideSystemApisFake(fakeSystemApi(), fakeGithubCiApi()),
        provideJobsApiFake(fakeJobsApi({ getLastRuns: failingRuns })),
        provideNotificationRunsApiFake(),
        { provide: HealthService, useValue: health },
        { provide: FRONT_BUILD, useValue: { deployedAt: null, commit: null, branch: null } },
      ],
    });
    const store = TestBed.inject(SystemStore);
    await store.load();
    expect(store.readFailed()).toBe(true);
  });

  it('en local et en E2E, aucune branche : pas de commit attendu', async () => {
    const store = await create({ build: { branch: null, commit: null } });

    expect(store.branchHead()).toBeNull();
    expect(store.verdict()).toBe('unknown');
  });
});

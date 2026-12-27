import { JobLastRun, JobState } from './job';
import {
  NIGHTLY_JOBS, NIGHTLY_JOB_MAX_AGE_HOURS, NextChallenge, NightlyJob, alertCount, alertList, watchStale, backupAlert, backupExpected, backupTone, deployedBranch, expectedNightlyJobs, deploymentVerdict, jobTone, nextChallengeState, nightlyJobs, sameCommit, shortCommit, toCiState,
} from './system';

const AT = '2026-11-04T00:00:03Z';
const SHA = '4f2a9c1d8e7b6a5f4e3d2c1b0a9f8e7d6c5b4a39';
const OTHER = '9b8a7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b';

function run(id: string, state: JobState | null, result: Record<string, unknown> | null = null, errorCode: string | null = null): JobLastRun {
  return { id, state, at: state === null ? null : AT, result, errorCode, retryAt: null, nextRunAt: null };
}

describe('système (domaine)', () => {
  it('la branche déployée : main en prod, env/staging au staging, aucune ailleurs', () => {
    expect(['production', 'staging', 'development', 'e2e'].map(deployedBranch)).toEqual(['main', 'env/staging', null, null]);
  });

  it('commit abrégé à 7 caractères, et comparaison qui tolère une empreinte abrégée', () => {
    expect(shortCommit(SHA)).toBe('4f2a9c1');
    expect(shortCommit(null)).toBeNull();
    expect(sameCommit(SHA, '4F2A9C1')).toBe(true);
    expect(sameCommit(SHA, OTHER)).toBe(false);
  });

  it('verdict du déploiement : à jour, identiques, en retard sur la branche, désalignés, inconnu', () => {
    expect(deploymentVerdict(SHA, SHA, SHA)).toBe('aligned');
    expect(deploymentVerdict(SHA, SHA, null)).toBe('same');
    expect(deploymentVerdict(SHA, SHA, OTHER)).toBe('pending');
    expect(deploymentVerdict(SHA, SHA, OTHER, true)).toBe('deploying');
    expect(alertCount({ verdict: 'deploying', apiDown: false, backup: 'ok', restoreTest: 'ok', jobs: [], ci: [] })).toBe(0);
    expect(deploymentVerdict(SHA, OTHER, SHA)).toBe('mismatch');
    expect(deploymentVerdict(null, SHA, SHA)).toBe('unknown');
    expect(deploymentVerdict(SHA, null, SHA)).toBe('unknown');
  });

  it('état de la CI d\'après GitHub : en cours tant que non terminée, rouge sur un échec, inconnu si annulée', () => {
    expect(toCiState('in_progress', null)).toBe('running');
    expect(toCiState('queued', null)).toBe('running');
    expect(toCiState('completed', 'success')).toBe('success');
    expect(['failure', 'timed_out', 'startup_failure'].map(c => toCiState('completed', c))).toEqual(['failure', 'failure', 'failure']);
    expect(toCiState('completed', 'cancelled')).toBe('unknown');
    expect(toCiState(null, null)).toBe('unknown');
  });

  it('couleur d\'une tâche : réussie, pool insuffisant ou extraits en échec à surveiller, échec, en cours, jamais lancée', () => {
    expect(jobTone(run('j', 'succeeded', { created: true }))).toBe('ok');
    expect(jobTone(run('j', 'succeeded', { checked: 10, updated: 1, failed: 0 }))).toBe('ok');
    expect(jobTone(run('j', 'succeeded', { checked: 10, updated: 1, failed: 2 }))).toBe('warn');
    expect(jobTone(run('j', 'retry_scheduled', null, 'admin.pool_insufficient'))).toBe('warn');
    expect(jobTone(run('j', 'succeeded', { created: true, relaxation: 0 }))).toBe('ok');
    expect(jobTone(run('j', 'succeeded', { created: true, relaxation: 1 }))).toBe('warn');
    expect(jobTone(run('j', 'failed'))).toBe('error');
    expect(jobTone(run('j', 'processing'))).toBe('running');
    expect(jobTone(run('j', 'deleted'))).toBe('none');
    expect(jobTone(run('j', null))).toBe('none');
    expect(jobTone(undefined)).toBe('none');
  });

  it('les tâches de la nuit, dans l\'ordre de la nuit, même celles que l\'API ne rend pas', () => {
    const jobs = nightlyJobs([run('daily-close-day', 'failed'), run('catalogue-refresh', 'succeeded'), run('autre', 'failed')]);

    expect(jobs.map(j => [j.id, j.tone])).toEqual([
      ['catalogue-refresh', 'ok'], ['daily-generate-challenge', 'none'], ['daily-close-day', 'error'], ['catalogue-purge-suggestion-index', 'none'],
      ['players-purge-expired-tokens', 'none'], ['playlists-purge-challenges', 'none'], ['live-purge-answers', 'none'], ['catalogue-youtube-clips', 'none'],
    ]);
  });

  it('clips YouTube : interrupteurs fermés (enabled: 0 aux deux étapes), la tâche est désactivée et jamais en retard', () => {
    const off = { ...run('catalogue-youtube-clips', 'succeeded'), result: { find: { enabled: 0 }, check: { enabled: 0 } } };
    const on = { ...run('catalogue-youtube-clips', 'succeeded'), result: { find: { enabled: 1 }, check: { enabled: 0 } } };

    expect(jobTone(off)).toBe('off');
    expect(jobTone(on)).toBe('ok');
    const now = new Date('2026-11-04T09:00:00Z');
    const old = { ...off, at: '2026-11-01T08:15:00Z' };
    expect(nightlyJobs([old], now, NIGHTLY_JOBS).find(j => j.id === 'catalogue-youtube-clips')?.tone).toBe('off');
  });

  it('sauvegarde : à jour jusqu\'à 26 heures, manquée au-delà, aucune au staging', () => {
    const now = new Date('2026-11-04T09:00:00Z');
    expect(backupTone('2026-11-04T03:00:41Z', now)).toBe('ok');
    expect(backupTone('2026-11-03T06:59:00Z', now)).toBe('stale');
    expect(backupTone(null, now)).toBe('none');
  });

  it('sauvegarde ou contrôle de restauration : un dernier passage en échec l\'emporte sur la dernière réussite', () => {
    const now = new Date('2026-11-04T09:00:00Z');
    const failure = { at: '2026-11-04T04:01:00Z', step: 'content', message: 'players.players : 20 lignes contre 120' };
    expect(backupTone('2026-11-04T03:00:41Z', now, failure)).toBe('failed');
    expect(backupTone(null, now, failure)).toBe('failed');
    expect(backupAlert('failed')).toBe(true);
    expect(backupAlert('stale')).toBe(true);
    expect(backupAlert('none')).toBe(false);
  });

  it('une sauvegarde attendue (la prod) qui n\'a jamais réussi est une alerte ; ailleurs, aucune sauvegarde est la normale', () => {
    expect(backupAlert('none', true)).toBe(true);
    expect(backupAlert('none', false)).toBe(false);
    expect(backupAlert('ok', true)).toBe(false);
    expect(['main', 'env/staging', null].map(b => backupExpected(b as 'main' | 'env/staging' | null))).toEqual([true, false, false]);
  });

  it('alertes : la sauvegarde et son contrôle jamais réussis comptent chacun, avec leur clé', () => {
    const base = { verdict: 'aligned' as const, apiDown: false, jobs: [], ci: [] };
    expect(alertList({ ...base, backup: 'none', restoreTest: 'none', backupExpected: true }).map(a => a.key)).toEqual(['backupNever', 'restoreNever']);
    expect(alertList({ ...base, backup: 'none', restoreTest: 'none' })).toEqual([]);
    expect(alertList({ ...base, backup: 'failed', restoreTest: 'stale', backupExpected: true }).map(a => a.key)).toEqual(['backupFailed', 'restoreStale']);
  });

  it('tâche de la nuit : en retard au-delà de la fenêtre (26 h), à la limite pas encore, jamais passée en retard si attendue', () => {
    expect(NIGHTLY_JOB_MAX_AGE_HOURS).toBe(26);
    const now = new Date('2026-11-04T09:00:00Z');
    const at = (hoursAgo: number): JobLastRun => ({ ...run('catalogue-refresh', 'succeeded'), at: new Date(now.getTime() - hoursAgo * 3_600_000).toISOString() });
    const tone = (runs: JobLastRun[], expected: readonly string[] = NIGHTLY_JOBS) => nightlyJobs(runs, now, expected)[0].tone;

    expect(tone([at(26)])).toBe('ok');
    expect(tone([at(26.1)])).toBe('late');
    expect(tone([])).toBe('late');
    // Pas attendue ici (staging, local) : jamais jugée en retard ; sans `now` non plus.
    expect(tone([at(40)], [])).toBe('ok');
    expect(tone([], [])).toBe('none');
    expect(nightlyJobs([at(40)])[0].tone).toBe('ok');
    // Une tâche en échec, à surveiller ou en cours garde sa couleur : le retard ne s'y ajoute pas.
    expect(tone([{ ...run('catalogue-refresh', 'failed'), at: at(40).at }])).toBe('error');
    expect(tone([{ ...run('catalogue-refresh', 'processing'), at: at(40).at }])).toBe('running');
  });

  it('les tâches attendues : toutes en prod, six au staging (ni catalogue-refresh ni les clips YouTube), aucune en local', () => {
    expect(expectedNightlyJobs('main')).toEqual(NIGHTLY_JOBS);
    expect(expectedNightlyJobs('env/staging')).not.toContain('catalogue-refresh');
    expect(expectedNightlyJobs('env/staging')).not.toContain('catalogue-youtube-clips');
    expect(expectedNightlyJobs('env/staging')).toHaveLength(6);
    expect(expectedNightlyJobs(null)).toEqual([]);
  });

  it('une tâche en retard compte une alerte, nommée', () => {
    const jobs: NightlyJob[] = [{ id: 'daily-close-day', tone: 'late', at: AT }];
    expect(alertList({ verdict: 'aligned', apiDown: false, backup: 'ok', restoreTest: 'ok', jobs, ci: [] })).toEqual([{ key: 'jobLate', subject: 'daily-close-day' }]);
  });

  it('le contrôle de restauration compte une alerte en échec ou en retard, aucune s\'il n\'a jamais tourné', () => {
    const base = { verdict: 'aligned' as const, apiDown: false, backup: 'ok' as const, jobs: [], ci: [] };
    expect(alertCount({ ...base, restoreTest: 'failed' })).toBe(1);
    expect(alertCount({ ...base, restoreTest: 'stale' })).toBe(1);
    expect(alertCount({ ...base, restoreTest: 'none' })).toBe(0);
    expect(alertCount({ ...base, backup: 'failed', restoreTest: 'ok' })).toBe(1);
  });

  it('compte les alertes : déploiement, API, sauvegarde, tâches à surveiller ou en échec, CI rouge', () => {
    const jobs: NightlyJob[] = [{ id: 'a', tone: 'ok', at: AT }, { id: 'b', tone: 'warn', at: AT }, { id: 'c', tone: 'error', at: AT }];
    const red = { branch: 'main', headSha: SHA, state: 'failure' as const, url: '' };

    expect(alertCount({ verdict: 'aligned', apiDown: false, backup: 'ok', restoreTest: 'ok', jobs: [], ci: [null] })).toBe(0);
    expect(alertCount({ verdict: 'pending', apiDown: true, backup: 'stale', restoreTest: 'ok', jobs, ci: [red, null] })).toBe(1 + 1 + 1 + 2 + 1);
    expect(alertCount({ verdict: 'mismatch', apiDown: false, backup: 'none', restoreTest: 'ok', jobs: [], ci: [] })).toBe(1);
  });
});

describe('diversité du tirage', () => {
  const base = { verdict: 'aligned' as const, apiDown: false, backup: 'ok' as const, restoreTest: 'ok' as const, ci: [] };
  const generated = (relaxation: number): JobLastRun => ({
    id: 'daily-generate-challenge', state: 'succeeded', at: AT, result: { created: true, relaxation }, errorCode: null, retryAt: null, nextRunAt: null,
  });

  it('une règle lâchée par le tirage lève une alerte dédiée, rien sinon', () => {
    const relaxed = nightlyJobs([generated(2)]);
    expect(relaxed.find(j => j.id === 'daily-generate-challenge')).toMatchObject({ tone: 'warn', diversityRelaxed: true });
    expect(alertList({ ...base, jobs: relaxed })).toEqual([{ key: 'diversityRelaxed' }]);

    const strict = nightlyJobs([generated(0)]);
    expect(strict.find(j => j.id === 'daily-generate-challenge')?.tone).toBe('ok');
    expect(alertList({ ...base, jobs: strict })).toEqual([]);
  });
});

describe('défi de demain', () => {
  const next = (overrides: Partial<NextChallenge> = {}): NextChallenge =>
    ({ date: '2026-11-05', eligibleCount: 212, requiredCount: 5, generated: false, ...overrides });

  it('prêt quand assez de morceaux sont hors cooldown, ou quand il est déjà tiré', () => {
    expect(nextChallengeState(next(), [])).toEqual({ kind: 'ready', eligibleCount: 212, generated: false });
    expect(nextChallengeState(next({ eligibleCount: 0, generated: true }), null).kind).toBe('ready');
  });

  it('pas assez de morceaux : une alerte', () => {
    const state = nextChallengeState(next({ eligibleCount: 3 }), []);
    expect(state).toEqual({ kind: 'insufficient', eligibleCount: 3, requiredCount: 5 });
    expect(alertCount({ verdict: 'aligned', apiDown: false, backup: 'ok', restoreTest: 'ok', jobs: [], ci: [], nextChallenge: state })).toBe(1);
  });

  it('la génération du jour a échoué : l\'heure du prochain essai, sans alerte de plus (la tâche compte déjà)', () => {
    const failed = { ...run('daily-generate-challenge', 'retry_scheduled', null, 'admin.pool_insufficient'), retryAt: '2026-11-04T00:10:00Z' };
    const state = nextChallengeState(next(), [failed]);
    expect(state).toEqual({ kind: 'retrying', retryAt: '2026-11-04T00:10:00Z' });
    expect(alertCount({ verdict: 'aligned', apiDown: false, backup: 'ok', restoreTest: 'ok', jobs: [], ci: [], nextChallenge: state })).toBe(0);
  });
});

describe('alertList : la veille des services externes', () => {
  const calm = { verdict: 'aligned', apiDown: false, backup: 'ok', restoreTest: 'ok', jobs: [], ci: [] } as const;

  it('alerte sur un passage en échec seulement', () => {
    const run = { at: '2026-11-02T06:01:12Z', url: 'https://github.test/veille' };
    expect(alertList({ ...calm, watch: { ...run, state: 'failure' } })).toEqual([{ key: 'watchFailure' }]);
    expect(alertList({ ...calm, watch: { ...run, state: 'success' } })).toEqual([]);
    expect(alertList({ ...calm, watch: null })).toEqual([]);
    expect(alertList({ ...calm, watchStale: true })).toEqual([{ key: 'watchStale' }]);
    const at = new Date('2026-11-10T00:00:00Z');
    expect(watchStale({ ...run, state: 'success' }, at)).toBe(false);
    expect(watchStale({ ...run, state: 'success' }, new Date('2026-11-11T00:00:00Z'))).toBe(true);
    expect(watchStale(null, at)).toBe(false);
  });
});

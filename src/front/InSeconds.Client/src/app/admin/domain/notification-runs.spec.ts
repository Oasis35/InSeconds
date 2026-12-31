import { EVENING, MORNING, notificationRun } from '../data-access/testing/fake-notification-runs-api';
import { isRunning, lastDayRuns, localized, notificationAlerts, pluralForm, runTone } from './notification-runs';

const totals = (failed: number) => ({ sent: 3, removed: 0, failed, kinds: [] });

describe('notification-runs', () => {
  it('le ton d\'une exécution : en cours, en échec, des envois ratés, réussie', () => {
    expect(runTone(notificationRun({ state: 'queued', totals: null }))).toBe('running');
    expect(runTone(notificationRun({ state: 'retry_scheduled', totals: null }))).toBe('error');
    expect(runTone(notificationRun({ totals: totals(1) }))).toBe('warn');
    expect(runTone(notificationRun({ totals: totals(0) }))).toBe('ok');
    expect(isRunning({ passes: [], nextRunAt: null, runs: [notificationRun(), notificationRun({ state: 'processing', totals: null })] })).toBe(true);
  });

  it('les 24 heures sont glissantes', () => {
    const runs = [notificationRun({ id: 'a', at: '2026-11-04T08:00:00Z' }), notificationRun({ id: 'b', at: '2026-11-03T08:00:00Z' })];

    expect(lastDayRuns(runs, new Date('2026-11-04T07:59:00Z')).map(r => r.id)).toEqual(['a', 'b']);
    expect(lastDayRuns(runs, new Date('2026-11-04T08:01:00Z')).map(r => r.id)).toEqual(['a']);
  });

  it('alerte sur un passage manqué, ou dont la dernière exécution a échoué ; une relance réussie la lève', () => {
    const failed = notificationRun({ id: 'x', state: 'failed', totals: null });
    const history = { passes: [MORNING, { ...EVENING, missedAt: '2026-11-03T19:00:00Z' }], nextRunAt: null };

    expect(notificationAlerts({ ...history, runs: [failed] })).toEqual([
      { key: 'notificationsFailed', name: MORNING.name }, { key: 'notificationsMissed', name: EVENING.name },
    ]);
    expect(notificationAlerts({ passes: [MORNING, EVENING], nextRunAt: null, runs: [notificationRun({ manual: true }), failed] })).toEqual([]);
  });

  it('les noms et les nombres suivent la langue', () => {
    expect(localized(MORNING.name, 'fr')).toBe('Matin');
    expect(localized(MORNING.name, 'en')).toBe('Morning');
    expect(pluralForm(0, 'fr')).toBe('one');
    expect(pluralForm(0, 'en')).toBe('other');
  });
});

import { ChallengeStats, ChallengeTrackStats } from './challenge';
import { DayKpis } from './dashboard';
import { dayFunnel, isFrozenDay, kpisFromPhoto, lastFrozenDay, tracksInChallengeOrder, successRate, tomorrowReadiness } from './day-view';
import { JobLastRun } from './job';

const kpis = (overrides: Partial<DayKpis> = {}): DayKpis => ({
  day: '2026-11-20', completedCount: 40, abandonedCount: 3, expiredCount: 2, pendingCount: 0, totalSessions: 45, completionRate: 88.9,
  medianScore: 2410, newPlayersCount: 7, accountsCreatedCount: 1, firstTimeFinishersCount: 6, arrivals: [], ...overrides,
});

const track = (overrides: Partial<ChallengeTrackStats> = {}): ChallengeTrackStats => ({
  position: 1, artist: 'A', title: 'T', totalAnswers: 20, artistCorrectRate: 50, titleCorrectRate: 50, extendedRate: 10, avgListenedSeconds: 2,
  guessTimeDistribution: [], notFoundCount: 10, ...overrides,
});

const photo = (overrides: Partial<ChallengeStats> = {}): ChallengeStats => ({
  id: 1, date: '2026-11-20', playerCount: 38, pendingCount: 0, abandonedCount: 3, expiredCount: 2, scoreMin: 0, scoreMax: 5000, scoreAvg: 2000,
  scoreMedian: 2300, maxPossibleScore: 5000, scoreDistribution: [], tracks: [], players: [], computedAt: '2026-11-22T00:05:00Z', canRecompute: true,
  ...overrides,
});

describe('jours figés', () => {
  const now = new Date('2026-11-22T10:00:00Z');

  it('J-2 est le dernier jour figé : la veille et le jour même restent en direct', () => {
    expect(lastFrozenDay(now)).toBe('2026-11-20');
    expect(isFrozenDay('2026-11-20', now)).toBe(true);
    expect(isFrozenDay('2026-11-19', now)).toBe(true);
    expect(isFrozenDay('2026-11-21', now)).toBe(false);
    expect(isFrozenDay('2026-11-22', now)).toBe(false);
  });

  it('les chiffres d\'un jour figé viennent de la photo, les nouveaux restent ceux du direct', () => {
    const view = kpisFromPhoto(kpis(), photo());

    expect(view.completedCount).toBe(38);
    expect(view.totalSessions).toBe(43);
    expect(view.medianScore).toBe(2300);
    expect(view.completionRate).toBe(88.4);
    expect(view.newPlayersCount).toBe(7);
  });

  it('sans photo, ou avec un défi calculé en direct, les chiffres du direct restent', () => {
    const live = kpis();
    expect(kpisFromPhoto(live, null)).toBe(live);
    expect(kpisFromPhoto(live, photo({ computedAt: null }))).toBe(live);
  });
});

describe('entonnoir', () => {
  it('commencées, puis chaque issue avec sa part des commencées', () => {
    const funnel = dayFunnel(kpis({ completedCount: 40, abandonedCount: 5, expiredCount: 5 }));

    expect(funnel.started).toBe(50);
    expect(funnel.steps.map(s => [s.key, s.count, s.percent])).toEqual([['completed', 40, 80], ['abandoned', 5, 10], ['unfinished', 5, 10]]);
  });

  it('« en cours » n\'apparaît que quand il y en a', () => {
    expect(dayFunnel(kpis({ pendingCount: 0 })).steps.some(s => s.key === 'pending')).toBe(false);
    expect(dayFunnel(kpis({ pendingCount: 4 })).steps.some(s => s.key === 'pending')).toBe(true);
  });

  it('sans partie commencée : pas de part (jamais « 0 % »)', () => {
    const funnel = dayFunnel(kpis({ completedCount: 0, abandonedCount: 0, expiredCount: 0, pendingCount: 0 }));

    expect(funnel.started).toBe(0);
    expect(funnel.steps.every(s => s.percent === null)).toBe(true);
  });
});

describe('morceaux du jour', () => {
  it('le taux de réussite est la part des réponses où artiste ou titre est trouvé, vide sans réponse', () => {
    expect(successRate(track({ totalAnswers: 20, notFoundCount: 5 }))).toBe(75);
    expect(successRate(track({ totalAnswers: 0, notFoundCount: 0 }))).toBeNull();
  });

  it('dans l\'ordre du défi, quel que soit le taux de réussite', () => {
    const ranked = tracksInChallengeOrder([
      track({ position: 1, totalAnswers: 20, notFoundCount: 2 }),
      track({ position: 2, totalAnswers: 0, notFoundCount: 0 }),
      track({ position: 3, totalAnswers: 20, notFoundCount: 15 }),
      track({ position: 4, totalAnswers: 20, notFoundCount: 10 }),
    ]);

    expect(ranked.map(r => r.track.position)).toEqual([1, 2, 3, 4]);
  });

  it('un petit effectif est signalé pour être grisé', () => {
    const [small, big] = tracksInChallengeOrder([track({ position: 1, totalAnswers: 2, notFoundCount: 0 }), track({ position: 2, totalAnswers: 30, notFoundCount: 30 })]);

    expect(big.small).toBe(false);
    expect(small.small).toBe(true);
  });
});

describe('demain prêt', () => {
  const next = { date: '2026-11-23', eligibleCount: 40, requiredCount: 5, generated: false };
  const run = (state: JobLastRun['state'], retryAt: string | null = null): JobLastRun =>
    ({ id: 'daily-generate-challenge', state, at: null, result: null, errorCode: null, retryAt, nextRunAt: null });

  it('la marge est ce qui reste au-delà du défi quand il n\'est pas tiré', () => {
    expect(tomorrowReadiness(next, null)).toEqual({ kind: 'ready', margin: 35, requiredCount: 5 });
  });

  it('un défi déjà tiré a ses morceaux hors du compte : la marge est le compte', () => {
    expect(tomorrowReadiness({ ...next, eligibleCount: 12, generated: true }, null)).toEqual({ kind: 'ready', margin: 12, requiredCount: 5 });
  });

  it('une marge sous un défi entier est faible', () => {
    expect(tomorrowReadiness({ ...next, eligibleCount: 9 }, null).kind).toBe('low');
    expect(tomorrowReadiness({ ...next, eligibleCount: 10 }, null).kind).toBe('ready');
  });

  it('pas assez de morceaux : insuffisant ; génération en échec : à surveiller avec l\'heure du prochain essai', () => {
    expect(tomorrowReadiness({ ...next, eligibleCount: 3 }, null)).toEqual({ kind: 'insufficient', eligibleCount: 3, requiredCount: 5 });
    expect(tomorrowReadiness(next, [run('retry_scheduled', '2026-11-23T00:10:00Z')])).toEqual({ kind: 'retrying', retryAt: '2026-11-23T00:10:00Z' });
  });
});

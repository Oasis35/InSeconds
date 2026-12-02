import {
  CohortRow, StatsDay, day1Rate, day7Rate, fillDays, gameTotals, isSmallCohort, pendingParts, percentOf, settledParts, shiftIsoDay, totalParts,
  unknownSourceCount,
} from './stats';

const row: CohortRow = { key: 'all', newPlayers: 10, day1Eligible: 8, day1Returned: 2, day7Eligible: 0, day7Returned: 0 };
const day = (completed: number, abandoned: number, expired: number, players = completed + abandoned + expired, date = '2026-11-01'): StatsDay =>
  ({ day: date, completed, abandoned, expired, players, firstTimePlayers: 0, medianScore: completed > 0 ? 3000 : null });

describe('stats', () => {
  it('rend un pourcentage arrondi, ou null sans éligible', () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBeNull();
    expect(day1Rate(row)).toBe(25);
    expect(day7Rate(row)).toBeNull();
  });

  it('les parties d\'un jour : celles qui ont une issue, celles en cours (joueurs moins issues), et le total', () => {
    const today = day(3, 1, 2, 9);

    expect(settledParts(today)).toBe(6);
    expect(pendingParts(today)).toBe(3);
    expect(totalParts(today)).toBe(9);
    // Jamais négatif, même si les chiffres se contredisent.
    expect(pendingParts(day(3, 1, 2, 4))).toBe(0);
  });

  it('le jour décalé, sans fuseau', () => {
    expect(shiftIsoDay('2026-11-01', -1)).toBe('2026-10-31');
    expect(shiftIsoDay('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('un point par jour de la période : un jour sans partie revient à zéro, sans médiane', () => {
    const filled = fillDays([day(2, 0, 0, 2, '2026-11-28'), day(1, 0, 0, 1, '2026-11-30')], 4, '2026-12-01');

    expect(filled.map(d => d.day)).toEqual(['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01']);
    expect(filled[1]).toEqual({ day: '2026-11-29', completed: 0, abandoned: 0, expired: 0, players: 0, firstTimePlayers: 0, medianScore: null });
    expect(filled[0].completed).toBe(2);
  });

  it('aucun point avant le premier jour de jeu (15/09/2026)', () => {
    const filled = fillDays([], 5, '2026-09-17');

    expect(filled.map(d => d.day)).toEqual(['2026-09-15', '2026-09-16', '2026-09-17']);
  });

  it('le bilan des parties : le taux est terminées sur commencées, les parties en cours exclues du dénominateur', () => {
    const totals = gameTotals([day(6, 2, 2), day(3, 0, 0, 5), day(0, 0, 0, 0)]);

    expect(totals).toEqual({ completed: 9, abandoned: 2, expired: 2, pending: 2, started: 15, settled: 13, completionRate: 69, emptyDays: 1 });
  });

  it('sans partie tranchée, pas de taux (jamais un 0 % trompeur)', () => {
    expect(gameTotals([day(0, 0, 0, 3), day(0, 0, 0, 0)]).completionRate).toBeNull();
    expect(gameTotals([]).completionRate).toBeNull();
  });

  it('un petit effectif : sous 10 éligibles', () => {
    expect(isSmallCohort(9)).toBe(true);
    expect(isSmallCohort(10)).toBe(false);
  });

  it('les arrivés sans source : le total moins ceux qui en ont une, jamais négatif', () => {
    const cohort = (newPlayers: number): CohortRow => ({ ...row, newPlayers });

    expect(unknownSourceCount({ overall: cohort(20), sources: [cohort(12), cohort(6)] })).toBe(2);
    expect(unknownSourceCount({ overall: cohort(3), sources: [cohort(5)] })).toBe(0);
  });
});

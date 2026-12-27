import { ALL_DAYS, ModeDay, daysOfPeriod, gamesBars, modeFigures } from './mode-activity';

describe('mode-activity', () => {
  /** `count` jours de suite à partir du 1er janvier 2026, une partie chacun. */
  const days = (count: number, more: Partial<ModeDay> = {}): ModeDay[] =>
    Array.from({ length: count }, (_, i) => ({ day: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10), games: 1, players: 1, extra: 0, ...more }));

  it('une période prend les derniers jours, « Tout » les prend tous, un historique plus court est pris entier', () => {
    expect(daysOfPeriod(days(40), 30).map(d => d.day).at(0)).toBe('2026-01-11');
    expect(daysOfPeriod(days(40), ALL_DAYS)).toHaveLength(40);
    expect(daysOfPeriod(days(4), 30)).toHaveLength(4);
  });

  it('les parties s\'additionnent, les joueurs se disent par jour (un même joueur revient d\'un jour à l\'autre)', () => {
    const figures = modeFigures([
      { day: '2026-01-01', games: 4, finished: 3, players: 2, extra: 1 }, { day: '2026-01-02', games: 0, finished: 1, players: 0, extra: 0 }, { day: '2026-01-03', games: 5, finished: 2, players: 3, extra: 2 },
    ]);
    expect(figures).toEqual({ games: 9, finished: 6, playersPerDay: 1.7, extra: 3 });
  });

  it('sans aucun jour, tout est à zéro ; sans parties terminées connues, rien n\'est inventé', () => {
    expect(modeFigures([])).toEqual({ games: 0, finished: null, playersPerDay: 0, extra: 0 });
    expect(modeFigures(days(2)).finished).toBeNull();
  });

  it('une barre par jour jusqu\'à 90 jours, une par mois au-delà, les parties conservées', () => {
    expect(gamesBars(days(90)).bars).toHaveLength(90);
    expect(gamesBars(days(2)).bars.map(b => b.label)).toEqual(['01/01', '02/01']);
    expect(gamesBars(days(91))).toEqual({ byMonth: true, bars: [{ label: '01/2026', games: 31 }, { label: '02/2026', games: 28 }, { label: '03/2026', games: 31 }, { label: '04/2026', games: 1 }] });
  });
});

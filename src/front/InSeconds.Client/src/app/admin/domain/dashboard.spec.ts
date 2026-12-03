import {
  addDays, arrivalShares, calendarCells, canGoToNextDay, canGoToPreviousDay, completionRateColor, fillActivity, formatDayLong, formatDayShort,
  maxDailyPlayers, monthsBetween, parseDay, shiftCalendarMonth, shiftDay, sourceLabelKey, todayUtc, totalPlayers,
} from './dashboard';

describe('dashboard (domaine)', () => {
  const available = ['2026-10-05', '2026-10-04', '2026-10-02'];
  const activity = [
    { day: '2026-10-03', playerCount: 0 }, { day: '2026-10-04', playerCount: 4 }, { day: '2026-10-05', playerCount: 10 },
  ];

  it('parseDay accepte un vrai jour aaaa-mm-jj, rien d\'autre', () => {
    expect(parseDay('2026-11-03')).toBe('2026-11-03');
    expect([null, undefined, '', 'hier', '2026-2-03', '2026-02-30', '2026-13-01'].map(parseDay)).toEqual([null, null, null, null, null, null, null]);
  });

  it('todayUtc rend le jour UTC, pas celui du navigateur', () => {
    expect(todayUtc(new Date('2026-10-05T23:59:00Z'))).toBe('2026-10-05');
    expect(todayUtc(new Date('2026-10-06T00:01:00Z'))).toBe('2026-10-06');
  });

  it('totalise et trouve le pic', () => {
    expect(totalPlayers(activity)).toBe(14);
    expect(maxDailyPlayers(activity)).toBe(10);
    expect(maxDailyPlayers([])).toBe(0);
  });

  it('fillActivity : un point par jour, les jours sans partie à zéro, jamais avant le lancement', () => {
    const filled = fillActivity([{ day: '2026-10-04', playerCount: 4 }], 4, '2026-10-05', '2026-10-01');
    expect(filled).toEqual([
      { day: '2026-10-02', playerCount: 0 }, { day: '2026-10-03', playerCount: 0 }, { day: '2026-10-04', playerCount: 4 }, { day: '2026-10-05', playerCount: 0 },
    ]);
    expect(fillActivity([], 30, '2026-10-05', '2026-10-04').map(a => a.day)).toEqual(['2026-10-04', '2026-10-05']);
  });

  it('couleur du taux de complétion', () => {
    expect(completionRateColor(70)).toBe('var(--color-success)');
    expect(completionRateColor(40)).toBe('var(--color-warn)');
    expect(completionRateColor(39.9)).toBe('var(--color-fail)');
  });

  describe('navigation de jour', () => {
    it('va vers le passé (delta < 0) et le futur (delta > 0)', () => {
      expect(shiftDay(available, '2026-10-04', -1)).toBe('2026-10-02');
      expect(shiftDay(available, '2026-10-04', 1)).toBe('2026-10-05');
    });

    it('rend null au bout de la liste ou sans jour disponible', () => {
      expect(shiftDay(available, '2026-10-05', 1)).toBeNull();
      expect(shiftDay(available, '2026-10-02', -1)).toBeNull();
      expect(shiftDay([], null, -1)).toBeNull();
    });

    it('un jour absent de la liste repart du plus récent', () => {
      expect(shiftDay(available, '2026-10-06', -1)).toBe('2026-10-05');
      expect(shiftDay(available, null, -1)).toBe('2026-10-05');
    });

    it('bornes des boutons', () => {
      expect(canGoToPreviousDay(available, '2026-10-05')).toBe(true);
      expect(canGoToPreviousDay(available, '2026-10-02')).toBe(false);
      expect(canGoToNextDay(available, '2026-10-05')).toBe(false);
      expect(canGoToNextDay(available, '2026-10-04')).toBe(true);
      expect(canGoToPreviousDay([], null)).toBe(false);
      expect(canGoToNextDay([], null)).toBe(false);
    });
  });

  it('met en forme un jour en UTC, en français et en anglais', () => {
    expect(formatDayLong('2026-10-05', 'fr')).toBe('lundi 5 octobre');
    expect(formatDayShort('2026-10-05', 'fr')).toContain('5');
    expect(formatDayLong('2026-10-05', 'en')).toContain('October');
    expect(formatDayLong('2026-01-01', 'fr')).toBe('jeudi 1 janvier');
  });
});

describe('sources d\'arrivée', () => {
  it('une source connue a sa traduction, un domaine s\'affiche tel quel', () => {
    expect(sourceLabelKey('instagram')).toBe('admin.sources.instagram');
    expect(sourceLabelKey('share')).toBe('admin.sources.share');
    expect(sourceLabelKey('google.com')).toBeNull();
  });

  it('les trois sources les plus fréquentes, puis le reste réuni avec `other`, en pourcentages', () => {
    expect(arrivalShares([
      { source: 'instagram', count: 6 }, { source: 'other', count: 2 }, { source: 'share', count: 1 },
      { source: 'direct', count: 1 }, { source: 'google.com', count: 1 },
    ])).toEqual([
      { source: 'instagram', count: 6, percent: 55 },
      { source: 'share', count: 1, percent: 9 },
      { source: 'direct', count: 1, percent: 9 },
      { source: null, count: 3, percent: 27 },
    ]);
  });

  it('pas de reste quand tout tient dans les trois premières ; rien sans arrivée', () => {
    expect(arrivalShares([{ source: 'direct', count: 2 }])).toEqual([{ source: 'direct', count: 2, percent: 100 }]);
    expect(arrivalShares([])).toEqual([]);
  });
});

describe('calendrier (domaine)', () => {
  it('calendarCells : des cases vides jusqu au lundi, puis un jour par case, ceux entre les bornes sélectionnables', () => {
    // Novembre 2026 commence un dimanche : six cases vides (lundi à samedi) avant le 1er.
    const cells = calendarCells('2026-11', '2026-11-03', '2026-11-25');

    expect(cells.slice(0, 6).every(c => c.day === null)).toBe(true);
    expect(cells).toHaveLength(6 + 30);
    expect(cells[6]).toEqual({ day: '2026-11-01', dayOfMonth: 1, selectable: false });
    const selectable = cells.filter(c => c.selectable);
    expect(selectable[0].day).toBe('2026-11-03');
    expect(selectable.at(-1)!.day).toBe('2026-11-25');
    expect(selectable).toHaveLength(23);
  });

  it('calendarCells : un mois qui commence un lundi n a aucune case vide, un mois bissextile a 29 jours', () => {
    expect(calendarCells('2026-06', '2026-01-01', '2026-12-31')[0].day).toBe('2026-06-01');
    expect(calendarCells('2028-02', '2028-01-01', '2028-12-31').filter(c => c.day !== null)).toHaveLength(29);
  });

  it('shiftCalendarMonth passe d une année à l autre', () => {
    expect(shiftCalendarMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftCalendarMonth('2026-12', 1)).toBe('2027-01');
  });

  it('addDays passe d un mois et d une année à l autre', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-01-03', -7)).toBe('2025-12-27');
  });

  it('monthsBetween liste les mois de l un à l autre, inclus', () => {
    expect(monthsBetween('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(monthsBetween('2026-12', '2026-12')).toEqual(['2026-12']);
  });
});

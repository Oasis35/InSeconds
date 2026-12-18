import { burstsAllowed, newYearSeason } from './new-year';

describe('burstsAllowed', () => {
  it('autorise les gerbes les 1er et 2 janvier seulement', () => {
    expect(burstsAllowed(new Date('2027-01-01T09:00:00'))).toBe(true);
    expect(burstsAllowed(new Date('2027-01-02T23:59:59'))).toBe(true);
    expect(burstsAllowed(new Date('2027-01-03T00:00:00'))).toBe(false);
    expect(burstsAllowed(new Date('2027-01-05T12:00:00'))).toBe(false);
  });

  it('jamais la veille, où les barres du logo clignotent', () => {
    expect(burstsAllowed(new Date('2026-12-31T22:00:00'))).toBe(false);
  });
});

describe('newYearSeason', () => {
  it('ouvre la veille : le 31 décembre, avec l\'année qui finit', () => {
    expect(newYearSeason(new Date('2026-12-31T00:00:00'))).toEqual({ phase: 'eve', year: 2026 });
    expect(newYearSeason(new Date('2026-12-31T23:59:59'))).toEqual({ phase: 'eve', year: 2026 });
  });

  it('passe à l\'année qui commence dès minuit, jusqu\'au 5 janvier inclus', () => {
    expect(newYearSeason(new Date('2027-01-01T00:00:00'))).toEqual({ phase: 'year', year: 2027 });
    expect(newYearSeason(new Date('2027-01-05T23:59:59'))).toEqual({ phase: 'year', year: 2027 });
  });

  it('ne fait rien avant le 31 décembre ni à partir du 6 janvier', () => {
    expect(newYearSeason(new Date('2026-12-30T12:00:00'))).toBeNull();
    expect(newYearSeason(new Date('2027-01-06T00:00:00'))).toBeNull();
    expect(newYearSeason(new Date('2027-07-01T12:00:00'))).toBeNull();
  });
});

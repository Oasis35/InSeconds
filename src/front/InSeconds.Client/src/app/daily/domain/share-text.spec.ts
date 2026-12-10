import { dayLabel } from './share-text';

describe('dayLabel', () => {
  it("jour/mois d'un jour de jeu, sur deux chiffres", () => {
    expect(dayLabel('2026-01-05')).toBe('05/01');
    expect(dayLabel('2026-10-28')).toBe('28/10');
  });
});

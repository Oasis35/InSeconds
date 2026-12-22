import { gapWith, returnedOrNull } from './stats';

describe('stats', () => {
  it("l'écart avec la période d'avant, à une décimale", () => {
    expect(gapWith(19.3, 17.1)).toBe(2.2);
    expect(gapWith(3, 5)).toBe(-2);
    expect(gapWith(4, 4)).toBe(0);
  });

  it("aucun écart sans période d'avant", () => {
    expect(gapWith(4, undefined)).toBeNull();
  });

  it("les revenus : un zéro seulement si quelqu'un a eu le temps de revenir", () => {
    expect(returnedOrNull(0, 3)).toBe(0);
    expect(returnedOrNull(0, 0)).toBeNull();
  });
});

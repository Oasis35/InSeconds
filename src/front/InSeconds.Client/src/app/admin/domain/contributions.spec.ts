import { MAX_SAS_MAX, MAX_SAS_MIN, isValidMaxSas } from './contributions';

describe('contributions', () => {
  it('accepte un plafond entier dans les bornes de l\'API', () => {
    expect(isValidMaxSas(MAX_SAS_MIN)).toBe(true);
    expect(isValidMaxSas(50)).toBe(true);
    expect(isValidMaxSas(MAX_SAS_MAX)).toBe(true);
  });

  it('refuse zéro, une valeur trop grande, un décimal et un texte vide', () => {
    expect(isValidMaxSas(MAX_SAS_MIN - 1)).toBe(false);
    expect(isValidMaxSas(MAX_SAS_MAX + 1)).toBe(false);
    expect(isValidMaxSas(12.5)).toBe(false);
    expect(isValidMaxSas(Number(''))).toBe(false);
    expect(isValidMaxSas(Number('abc'))).toBe(false);
  });
});

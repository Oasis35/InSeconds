import { decadeLabel, firstHintSeconds, hintLevelAt } from './hint';

describe('hintLevelAt', () => {
  const unlock = [1, 3, 5, 10];

  it.each([
    [0.5, 0],
    [1, 1],
    [2, 1],
    [3, 2],
    [4, 2],
    [5, 3],
    [10, 4],
  ])("à %s s d'écoute, le niveau offert est %s", (seconds, level) => {
    expect(hintLevelAt(unlock, seconds)).toBe(level);
  });

  it('sans seuil, jamais de niveau', () => {
    expect(hintLevelAt([], 10)).toBe(0);
  });
});

describe('firstHintSeconds', () => {
  it('le premier seuil, ou rien', () => {
    expect(firstHintSeconds([1, 3, 5, 10])).toBe(1);
    expect(firstHintSeconds([])).toBeNull();
  });
});

describe('decadeLabel', () => {
  it('deux chiffres avant 2000, le millésime en entier ensuite', () => {
    expect(decadeLabel('1990')).toEqual({ year: 1990, short: '90' });
    expect(decadeLabel('1960')).toEqual({ year: 1960, short: '60' });
    expect(decadeLabel('2000')).toEqual({ year: 2000, short: '2000' });
    expect(decadeLabel('2020')).toEqual({ year: 2020, short: '2020' });
  });
});

import { verdictOf } from './round-result';

describe('verdictOf', () => {
  it.each([
    [true, true, 'all'],
    [true, false, 'half'],
    [false, true, 'half'],
    [false, false, 'none'],
    [null, null, 'none'],
  ] as const)('artiste %s, titre %s : %s', (artistCorrect, titleCorrect, verdict) => {
    expect(verdictOf({ artistCorrect, titleCorrect })).toBe(verdict);
  });
});

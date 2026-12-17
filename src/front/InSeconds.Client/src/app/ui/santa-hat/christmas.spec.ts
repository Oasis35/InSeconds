import { isChristmasSeason } from './christmas';

describe('isChristmasSeason', () => {
  it.each([
    ['2026-12-01T09:00:00', true],
    ['2026-12-17T23:59:00', true],
    ['2026-12-25T23:59:59', true],
    ['2026-12-26T00:00:00', false],
    ['2027-01-03T12:00:00', false],
    ['2026-11-30T23:59:59', false],
    ['2026-07-14T12:00:00', false],
  ])('%s : %s', (local, expected) => {
    expect(isChristmasSeason(new Date(local))).toBe(expected);
  });
});

import { timeAgo } from './silent-search';

describe('timeAgo', () => {
  const now = Date.parse('2026-12-22T09:10:00Z');

  it.each([
    ['2026-12-22T09:09:20Z', 'il y a 40 s'],
    ['2026-12-22T09:05:30Z', 'il y a 4 min'],
    ['2026-12-22T07:00:00Z', 'il y a 2 h'],
    ['2026-12-22T09:10:30Z', 'il y a 0 s'],
  ])('%s se dit « %s »', (since, expected) => {
    // Intl met des espaces insécables entre le nombre et l'unité.
    expect(timeAgo(since, now, 'fr').replace(/\s/g, ' ')).toBe(expected);
  });

  it('suit la langue', () => {
    expect(timeAgo('2026-12-22T09:05:30Z', now, 'en')).toMatch(/^4 min.* ago$/);
  });
});

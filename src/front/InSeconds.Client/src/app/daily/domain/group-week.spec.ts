import { GroupWeekLine, groupWeekKey } from './group-week';

describe('groupWeekKey', () => {
  const line = (rank: number, tied: boolean, winners: string[]): GroupWeekLine => ({ group: 'G', rank, tied, winners });

  it.each([
    [line(1, false, []), 'won'],
    [line(1, true, ['Léa']), 'tied'],
    [line(2, false, ['Léa']), 'lostOne'],
    [line(3, false, ['Léa', 'Max']), 'lostMany'],
  ])('%o donne %s', (input, key) => {
    expect(groupWeekKey(input)).toBe(key);
  });
});

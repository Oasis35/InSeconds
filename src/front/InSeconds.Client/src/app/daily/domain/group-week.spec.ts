import { GroupWeekLine, groupWeekKey, groupWeekSignals } from './group-week';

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

describe('groupWeekSignals', () => {
  it.each([
    ['2027-01-18T00:00:00Z', true],
    ['2027-01-20T23:59:59Z', true],
    ['2027-01-21T00:00:00Z', false],
  ])('la semaine du 11/01, à %s : %s', (now, signals) => {
    expect(groupWeekSignals('2027-01-11', new Date(now))).toBe(signals);
  });
});

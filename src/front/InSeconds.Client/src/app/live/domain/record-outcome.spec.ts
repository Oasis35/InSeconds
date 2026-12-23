import { recordOutcome } from './record-outcome';

describe('recordOutcome', () => {
  it.each([
    [1000, null, { kind: 'first', gap: 0 }],
    [0, null, null],
    [1000, 850, { kind: 'beaten', gap: 150 }],
    [850, 850, { kind: 'equal', gap: 0 }],
    [600, 850, { kind: 'below', gap: 250 }],
  ] as const)('%s points face à %s', (total, record, expected) => {
    expect(recordOutcome(total, record)).toEqual(expected);
  });
});

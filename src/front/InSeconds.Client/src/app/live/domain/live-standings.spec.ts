import { waitingNames } from './live-standings';

describe('waitingNames', () => {
  it('nomme jusqu\'à quatre membres, puis compte les autres', () => {
    expect(waitingNames(['A', 'B', 'C', 'D'])).toEqual({ names: ['A', 'B', 'C', 'D'], rest: 0 });
    expect(waitingNames(['A', 'B', 'C', 'D', 'E'])).toEqual({ names: ['A', 'B', 'C'], rest: 2 });
  });
});

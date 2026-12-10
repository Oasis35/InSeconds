import { answerSound } from './answer-sound';

describe('answerSound', () => {
  it('choisit le son selon ce qui est trouvé', () => {
    expect(answerSound(true, true)).toBe('correct');
    expect(answerSound(true, false)).toBe('partial');
    expect(answerSound(false, true)).toBe('partial');
    expect(answerSound(false, false)).toBe('wrong');
  });
});

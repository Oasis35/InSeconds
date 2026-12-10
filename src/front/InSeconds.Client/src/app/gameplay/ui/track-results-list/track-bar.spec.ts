import { trackBar } from './track-bar';

describe('trackBar', () => {
  it('verte quand artiste et titre sont trouvés, rouge quand rien ne l\'est', () => {
    expect(trackBar({ artistCorrect: true, titleCorrect: true })).toBe('var(--color-success)');
    expect(trackBar({ artistCorrect: false, titleCorrect: false })).toBe('var(--color-fail)');
  });

  it('moitié-moitié quand un seul des deux est trouvé', () => {
    expect(trackBar({ artistCorrect: true, titleCorrect: false })).toContain('linear-gradient');
    expect(trackBar({ artistCorrect: false, titleCorrect: true })).toContain('linear-gradient');
  });

  it('éteinte sans réponse', () => {
    expect(trackBar({ artistCorrect: null, titleCorrect: null })).toBe('var(--text-sep)');
  });
});

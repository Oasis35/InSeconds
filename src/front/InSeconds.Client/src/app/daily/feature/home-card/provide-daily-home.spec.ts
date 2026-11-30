import { homePhaseOf } from './provide-daily-home';

describe('homePhaseOf', () => {
  it.each([
    ['welcome', 'play'],
    ['resume_prompt', 'play'],
    ['no_challenge', 'play'],
    ['done', 'done'],
    ['already_played', 'done'],
    ['error', 'error'],
    ['loading', 'loading'],
  ] as const)('l\'écran %s est la phase %s', (screen, phase) => {
    expect(homePhaseOf(screen, false)).toBe(phase);
  });

  it('la manche qui s\'ouvre passe l\'accueil en chargement, quel que soit l\'écran', () => {
    expect(homePhaseOf('welcome', true)).toBe('loading');
    expect(homePhaseOf('done', true)).toBe('loading');
  });
});

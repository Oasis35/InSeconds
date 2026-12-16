import { cooldownTone } from './cooldown';

describe('cooldown (domaine)', () => {
  it('colore le cooldown : rouge sous 7 jours, orange sous le seuil de 14, vert au-delà', () => {
    expect([0, 6].map(cooldownTone)).toEqual(['low', 'low']);
    expect([7, 13].map(cooldownTone)).toEqual(['medium', 'medium']);
    expect([14, 120].map(cooldownTone)).toEqual(['high', 'high']);
  });
});

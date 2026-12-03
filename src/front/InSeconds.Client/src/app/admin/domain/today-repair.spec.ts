import { toReplaceBlock, trackLabel } from './today-repair';

describe('today-repair', () => {
  it('toReplaceBlock : vide = remplaçable, in_progress, et tout le reste = joué (prudence)', () => {
    expect(toReplaceBlock(undefined)).toBeNull();
    expect(toReplaceBlock(null)).toBeNull();
    expect(toReplaceBlock('')).toBeNull();
    expect(toReplaceBlock('in_progress')).toBe('in_progress');
    expect(toReplaceBlock('played')).toBe('played');
    expect(toReplaceBlock('autre')).toBe('played');
  });

  it('trackLabel : position, artiste et titre', () => {
    expect(trackLabel({ position: 3, artist: 'Eminem', title: 'Lose Yourself' })).toBe('3. Eminem - Lose Yourself');
  });
});

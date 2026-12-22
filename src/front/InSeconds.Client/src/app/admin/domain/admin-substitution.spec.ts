import { LARGE_GAP_SECONDS, deezerTrackUrl, gapSign, isLargeGap } from './admin-substitution';

describe('admin-substitution', () => {
  it('le lien Deezer d\'un titre', () => {
    expect(deezerTrackUrl(3135556)).toBe('https://www.deezer.com/track/3135556');
  });

  it('le signe d\'un écart de durée', () => {
    expect(gapSign(5)).toBe('+');
    expect(gapSign(-12)).toBe('-');
    expect(gapSign(0)).toBe('');
  });

  it('un écart qui mérite l\'œil dépasse le seuil, dans un sens ou dans l\'autre', () => {
    expect(isLargeGap(LARGE_GAP_SECONDS)).toBe(false);
    expect(isLargeGap(LARGE_GAP_SECONDS + 1)).toBe(true);
    expect(isLargeGap(-(LARGE_GAP_SECONDS + 1))).toBe(true);
    expect(isLargeGap(null)).toBe(false);
  });
});

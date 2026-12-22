import { LARGE_GAP_SECONDS, NO_SUBSTITUTION_COUNTS, NO_SUBSTITUTION_FILTERS, deezerTrackUrl, filtersForPlaylist, gapSign, isLargeGap, playlistTally } from './admin-substitution';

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

  it('les remplacés d\'une playlist sont les lignes actives, les relus ceux qui ont une décision ; un refus n\'est plus un remplacement', () => {
    expect(playlistTally({ ...NO_SUBSTITUTION_COUNTS, toReview: 40, reviewed: 7, chosen: 3, rejected: 5 })).toEqual({ replaced: 50, reviewed: 10 });
    expect(playlistTally(NO_SUBSTITUTION_COUNTS)).toEqual({ replaced: 0, reviewed: 0 });
  });

  it('ouvrir une playlist commence par toutes ses lignes, sans playlist par « À relire »', () => {
    expect(filtersForPlaylist(4)).toEqual({ ...NO_SUBSTITUTION_FILTERS, playlist: 4, view: 'all' });
    expect(filtersForPlaylist(null)).toEqual(NO_SUBSTITUTION_FILTERS);
  });
});

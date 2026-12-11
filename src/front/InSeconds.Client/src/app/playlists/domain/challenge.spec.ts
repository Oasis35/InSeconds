import { PLAYLIST_INPUT_MAX, challengePath, challengeUrl, isLooping, isPlaylistInputValid, playWarning } from './challenge';

describe('challenge', () => {
  it('le lien d\'un défi est court : /p/<code>', () => {
    expect(challengePath('ABCD2345')).toBe('/p/ABCD2345');
    expect(challengeUrl('https://inseconds.cc', 'ABCD2345')).toBe('https://inseconds.cc/p/ABCD2345');
  });

  it('un texte vide, d\'espaces ou trop long n\'est pas envoyé', () => {
    expect(isPlaylistInputValid('')).toBe(false);
    expect(isPlaylistInputValid('   ')).toBe(false);
    expect(isPlaylistInputValid('x'.repeat(PLAYLIST_INPUT_MAX + 1))).toBe(false);
    expect(isPlaylistInputValid(' https://link.deezer.com/s/3xK9 ')).toBe(true);
  });

  it('on reboucle quand tous les morceaux ont été vus', () => {
    expect(isLooping({ playableTracks: 12, seenTracks: 10 })).toBe(false);
    expect(isLooping({ playableTracks: 12, seenTracks: 12 })).toBe(true);
  });

  it('l\'avertissement : moins de la moitié retrouvée chez Spotify, ou petite playlist, sinon rien', () => {
    expect(playWarning({ playableTracks: 38, sourceTracks: 100, smallPlaylist: false, truncatedFrom: null })).toBe('low');
    expect(playWarning({ playableTracks: 50, sourceTracks: 100, smallPlaylist: false, truncatedFrom: null })).toBeNull();
    expect(playWarning({ playableTracks: 9, sourceTracks: null, smallPlaylist: true, truncatedFrom: null })).toBe('small');
    expect(playWarning({ playableTracks: 42, sourceTracks: null, smallPlaylist: false, truncatedFrom: null })).toBeNull();
    expect(playWarning({ playableTracks: 600, sourceTracks: null, smallPlaylist: false, truncatedFrom: 1500 })).toBe('capped');
  });
});

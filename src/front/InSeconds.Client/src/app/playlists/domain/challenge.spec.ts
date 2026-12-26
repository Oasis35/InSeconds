import { PLAYLIST_INPUT_MAX, challengePath, challengeUrl, isLooping, isPlaylistInputValid, isTruncated } from './challenge';

describe('challenge', () => {
  it('le lien d\'un défi est court : /p/<code>', () => {
    expect(challengePath('ABCD2345')).toBe('/p/ABCD2345');
    expect(challengeUrl('https://inseconds.cc', 'ABCD2345')).toBe('https://inseconds.cc/p/ABCD2345?utm_source=share');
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

  it('seule une playlist plus longue que le plafond de lecture prévient avant de jouer', () => {
    expect(isTruncated({ truncatedFrom: null })).toBe(false);
    expect(isTruncated({ truncatedFrom: 1500 })).toBe(true);
  });
});

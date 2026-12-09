import { ContribTrack, isSearchable, trackSubtitle } from './contrib-track';

const track: ContribTrack = { deezerTrackId: 1, artist: 'Alizée', title: 'J’en ai marre', releaseYear: 2003, previewUrl: 'https://cdn.example/1.mp3', alreadyProposed: false, inCatalogue: false, inSas: false };

describe('contrib-track', () => {
  it('une recherche doit avoir au moins deux caractères utiles et au plus cent', () => {
    expect(isSearchable('')).toBe(false);
    expect(isSearchable('a')).toBe(false);
    expect(isSearchable('  a ')).toBe(false);
    expect(isSearchable('al')).toBe(true);
    expect(isSearchable('a'.repeat(100))).toBe(true);
    expect(isSearchable('a'.repeat(101))).toBe(false);
  });

  it("le sous-titre donne l'artiste et l'année, ou l'artiste seul sans année", () => {
    expect(trackSubtitle(track)).toBe('Alizée · 2003');
    expect(trackSubtitle({ ...track, releaseYear: null })).toBe('Alizée');
  });
});

import { UnavailableTrack, tracksToShow } from './unavailable';

describe('unavailable', () => {
  const silent = (n: number): UnavailableTrack[] => Array.from({ length: n }, (_, i) => ({ artist: 'A', title: `Muet ${i}`, canFind: false }));
  const LOST: UnavailableTrack = { artist: 'Phoenix', title: 'Lisztomania', canFind: true };

  it('au-delà de 10 % d\'indisponibles, tout se montre', () => {
    expect(tracksToShow({ tracks: silent(11), announcedTracks: 100, sourceCapped: false })).toHaveLength(11);
    expect(tracksToShow({ tracks: [LOST, ...silent(10)], announcedTracks: 100, sourceCapped: false })).toHaveLength(11);
  });

  it('jusqu\'à 10 %, rien, sauf les perdus de Spotify que le joueur peut retrouver', () => {
    expect(tracksToShow({ tracks: silent(10), announcedTracks: 100, sourceCapped: false })).toEqual([]);
    expect(tracksToShow({ tracks: [LOST, ...silent(3)], announcedTracks: 100, sourceCapped: false })).toEqual([LOST]);
  });

  it('sans liste sous la main ou sans taille connue, aucune conclusion', () => {
    expect(tracksToShow({ tracks: null, announcedTracks: 100, sourceCapped: false })).toEqual([]);
    expect(tracksToShow({ tracks: silent(40), announcedTracks: null, sourceCapped: false })).toEqual([]);
  });
});

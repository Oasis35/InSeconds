import { VoteTrack, seriesPosition } from './vote';

describe('seriesPosition', () => {
  const track = (candidateId: number, myChoice: VoteTrack['myChoice'] = null): VoteTrack => ({ candidateId, artist: 'A', title: 'T', releaseYear: null, myChoice });

  it('compte la série lue au chargement, pas les voix d\'avant', () => {
    const tracks = [track(1, 'yes'), track(2, 'no'), track(3)];

    expect(seriesPosition(tracks, [2, 3], tracks[2])).toEqual({ index: 2, total: 2 });
  });

  it('rien sans morceau en cours, ni quand on corrige une voix', () => {
    const tracks = [track(1, 'yes')];

    expect(seriesPosition(tracks, [], null)).toBeNull();
    expect(seriesPosition(tracks, [], tracks[0])).toBeNull();
  });
});

import { DayStats, TrackStat } from './daily';
import { storyData } from './story';

const track = (over: Partial<TrackStat>): TrackStat => ({
  position: 1, artist: 'Eminem', title: 'Lose Yourself', releaseYear: 2002, deezerTrackId: 42, coverUrl: null,
  averageSecondsWhenCorrect: null, artistCorrect: true, titleCorrect: true, listenedSeconds: 0.5, score: 850,
  distribution: [], notFoundCount: 0, ...over,
});

const stats = (over: Partial<DayStats> = {}): DayStats => ({
  yourScore: 1500, medianScore: 1000, totalPlayers: 8, currentStreak: 1, freezesUsed: 0, freezeMilestone: false,
  minScore: 0, maxScore: 3000, maxPossibleScore: 3000, betterThanPercent: 78,
  scoreDistribution: [{ minScore: 0, maxScore: 999, count: 2 }, { minScore: 1000, maxScore: 1999, count: 4 }, { minScore: 2000, maxScore: 3000, count: 1 }],
  tracks: [
    track({}),
    track({ position: 2, titleCorrect: false, listenedSeconds: 1.5, releaseYear: null }),
    track({ position: 3, artistCorrect: false, titleCorrect: false, listenedSeconds: 10 }),
  ],
  ...over,
});

describe('storyData', () => {
  it('résume la partie sans rien qui nomme un morceau', () => {
    const data = storyData(stats(), '2026-12-27')!;

    expect(data.score).toBe(1500);
    expect(data.recognised).toBe(2);
    expect(data.listenedSeconds).toBe(12);
    expect(data.tracks.map(t => t.result)).toEqual(['both', 'one', 'none']);
    expect(data.tracks[1].releaseYear).toBeNull();
    expect(data.bars).toEqual([{ height: 0.5, own: false }, { height: 1, own: true }, { height: 0.25, own: false }]);
    expect(JSON.stringify(data)).not.toMatch(/Eminem|Lose Yourself|42/);
  });

  it.each([null, 0])('sans pourcentage à montrer (%s), ni phrase ni répartition', percent => {
    const data = storyData(stats({ betterThanPercent: percent }), '2026-12-27')!;

    expect(data.betterThanPercent).toBeNull();
    expect(data.bars).toEqual([]);
  });

  it('rien tant que la partie du jour n\'est pas terminée', () => {
    expect(storyData(stats({ yourScore: null }), '2026-12-27')).toBeNull();
    expect(storyData(stats({ tracks: [] }), '2026-12-27')).toBeNull();
  });
});

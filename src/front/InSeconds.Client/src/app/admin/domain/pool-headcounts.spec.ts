import { isDrawableTomorrow, poolHeadcounts, tomorrowOf } from './pool-headcounts';
import { poolTrack } from './testing/pool-track.fixture';

const NOW = new Date('2026-12-02T10:00:00Z');

describe('pool-headcounts', () => {
  it('tomorrowOf : le jour UTC suivant, même tard le soir', () => {
    expect(tomorrowOf(NOW)).toBe('2026-12-03');
    expect(tomorrowOf(new Date('2026-12-31T23:59:00Z'))).toBe('2027-01-01');
  });

  it('un morceau jamais tiré, jouable, est tirable demain', () => {
    expect(isDrawableTomorrow(poolTrack(), NOW)).toBe(true);
  });

  it('un morceau dont le déblocage tombe demain est tirable, après-demain non', () => {
    expect(isDrawableTomorrow(poolTrack({ usageCount: 1, unlockDate: '2026-12-03' }), NOW)).toBe(true);
    expect(isDrawableTomorrow(poolTrack({ usageCount: 1, unlockDate: '2026-12-04' }), NOW)).toBe(false);
  });

  it('un morceau désactivé, sans extrait ou au extrait inconnu n\'est jamais tirable', () => {
    expect(isDrawableTomorrow(poolTrack({ isDisabled: true }), NOW)).toBe(false);
    expect(isDrawableTomorrow(poolTrack({ preview: 'missing' }), NOW)).toBe(false);
    expect(isDrawableTomorrow(poolTrack({ preview: 'unknown' }), NOW)).toBe(false);
  });

  it('seul le cooldown du Daily compte : un morceau joué par la Survie reste tirable', () => {
    const runsOnly = poolTrack({
      usages: [{ mode: 'runs', usageCount: 3, lastUsedDate: '2026-12-02', unlockDate: '2026-12-30', inCurrentChallenge: false, answerCount: 0, foundCount: 0 }],
    });
    expect(isDrawableTomorrow(runsOnly, NOW)).toBe(true);
  });

  it('poolHeadcounts : total, jouables, tirables demain', () => {
    const tracks = [
      poolTrack({ id: 1 }),
      poolTrack({ id: 2, usageCount: 1, unlockDate: '2026-12-20' }),
      poolTrack({ id: 3, preview: 'missing' }),
      poolTrack({ id: 4, isDisabled: true }),
    ];
    expect(poolHeadcounts(tracks, NOW)).toEqual({ total: 4, playable: 2, drawableTomorrow: 1 });
  });
});

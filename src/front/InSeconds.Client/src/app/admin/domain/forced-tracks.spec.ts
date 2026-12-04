import { ForcedTracks, forceBlockOf, withSelection } from './forced-tracks';
import { poolTrack } from './testing/pool-track.fixture';

const NOW = new Date('2026-12-04T10:00:00Z');
const FORCED: ForcedTracks = { date: '2026-12-05', required: 5, generated: false, trackIds: [], replacedToday: 0 };

describe('forced-tracks', () => {
  it('rien à bloquer sans sélection, ni tant que l\'état n\'est pas lu', () => {
    expect(forceBlockOf([], FORCED, NOW)).toBeNull();
    expect(forceBlockOf([poolTrack({ id: 1 })], null, NOW)).toBeNull();
  });

  it('des morceaux tirables demain peuvent être imposés', () => {
    expect(forceBlockOf([poolTrack({ id: 1 }), poolTrack({ id: 2, usageCount: 1, unlockDate: '2026-12-05' })], FORCED, NOW)).toBeNull();
  });

  it('un morceau en cooldown, désactivé ou sans extrait bloque', () => {
    expect(forceBlockOf([poolTrack({ id: 1, usageCount: 1, unlockDate: '2026-12-06' })], FORCED, NOW)).toBe('notDrawable');
    expect(forceBlockOf([poolTrack({ id: 1, isDisabled: true })], FORCED, NOW)).toBe('notDrawable');
    expect(forceBlockOf([poolTrack({ id: 1, preview: 'missing' })], FORCED, NOW)).toBe('notDrawable');
  });

  it('plus qu\'un défi n\'en compte, en comptant ceux déjà imposés', () => {
    const six = [1, 2, 3, 4, 5, 6].map(id => poolTrack({ id }));
    expect(forceBlockOf(six, FORCED, NOW)).toBe('tooMany');
    expect(forceBlockOf([poolTrack({ id: 9 }), poolTrack({ id: 10 })], { ...FORCED, trackIds: [1, 2, 3, 4] }, NOW)).toBe('tooMany');
    expect(forceBlockOf([poolTrack({ id: 2 }), poolTrack({ id: 10 })], { ...FORCED, trackIds: [1, 2, 3, 4] }, NOW)).toBeNull();
  });

  it('demain déjà tiré : fermé', () => {
    expect(forceBlockOf([poolTrack({ id: 1 })], { ...FORCED, generated: true }, NOW)).toBe('closed');
  });

  it('withSelection : l\'union sans doublon', () => {
    expect(withSelection({ ...FORCED, trackIds: [1, 2] }, [poolTrack({ id: 2 }), poolTrack({ id: 3 })])).toEqual([1, 2, 3]);
  });
});

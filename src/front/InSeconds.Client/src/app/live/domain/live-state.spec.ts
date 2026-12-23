import { LIVE_ABOARD, LIVE_ANSWERED, LIVE_PARKED, LIVE_PLAYING, LIVE_REVEAL } from '../data-access/testing/fake-live-api';
import { secondsLeft, toRoundResult, tripPosition } from './live-state';

describe('live-state', () => {
  it('une durée reçue se décompte sur l\'appareil et ne passe jamais sous zéro', () => {
    expect(secondsLeft(5, 1500)).toBe(3.5);
    expect(secondsLeft(5, 9000)).toBe(0);
  });

  it('la place dans le trajet avance au départ du morceau suivant, pas à la réponse', () => {
    expect(tripPosition(LIVE_PARKED)).toBe(1);
    expect(tripPosition(LIVE_ABOARD)).toBe(1);
    expect(tripPosition(LIVE_PLAYING)).toBe(1);
    expect(tripPosition(LIVE_ANSWERED)).toBe(1);
    expect(tripPosition({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, number: 8, reveal: null } })).toBe(2);
  });

  it('un trajet fini reste sur son dernier morceau', () => {
    const stops = [1, 2, 3, 4, 5].map(stopNumber => ({ stopNumber, artistCorrect: false, titleCorrect: false, score: 0 }));
    expect(tripPosition({ ...LIVE_ABOARD, stop: null, trip: { length: 5, totalScore: 0, completed: true, stops } })).toBe(5);
  });

  it('le résultat ne dit rien des autres joueurs', () => {
    expect(toRoundResult(LIVE_REVEAL)).toMatchObject({ correctArtist: 'Daft Punk', listenedSeconds: 1, distribution: [], notFoundCount: 0 });
  });
});

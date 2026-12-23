import { LIVE_ABOARD, LIVE_ANSWERED, LIVE_REVEAL } from '../data-access/testing/fake-live-api';
import { otherOutcome, secondsLeft, toRoundResult, tripPosition } from './live-state';

describe('live-state', () => {
  it('une durée reçue se décompte sur l\'appareil et ne passe jamais sous zéro', () => {
    expect(secondsLeft(5, 1500)).toBe(3.5);
    expect(secondsLeft(5, 9000)).toBe(0);
  });

  it('la place dans le trajet avance au départ du morceau suivant, pas à la réponse', () => {
    expect(tripPosition(null, false)).toBe(1);
    expect(tripPosition(LIVE_ABOARD.trip, false)).toBe(1);
    expect(tripPosition(LIVE_ANSWERED.trip, true)).toBe(1);
    expect(tripPosition(LIVE_ANSWERED.trip, false)).toBe(2);
  });

  it('un trajet fini reste sur son dernier morceau', () => {
    const stops = [1, 2, 3, 4, 5].map(stopNumber => ({ stopNumber, artistCorrect: false, titleCorrect: false, score: 0 }));
    expect(tripPosition({ length: 5, totalScore: 0, completed: true, averageAnswerSeconds: 24, averageWaitSeconds: 11, stops }, false)).toBe(5);
  });

  it('un autre joueur cherche encore, a tout trouvé, un seul des deux, ou rien', () => {
    const other = { pseudo: 'Tom', done: true, artistCorrect: true, titleCorrect: true, listenedSeconds: 1 };
    expect(otherOutcome({ ...other, done: false })).toBe('searching');
    expect(otherOutcome(other)).toBe('found');
    expect(otherOutcome({ ...other, titleCorrect: false })).toBe('artist');
    expect(otherOutcome({ ...other, artistCorrect: false })).toBe('title');
    expect(otherOutcome({ ...other, artistCorrect: false, titleCorrect: false })).toBe('missed');
  });

  it('le résultat ne dit rien des autres joueurs', () => {
    expect(toRoundResult(LIVE_REVEAL)).toMatchObject({ correctArtist: 'Daft Punk', listenedSeconds: 1, distribution: [], notFoundCount: 0 });
  });
});

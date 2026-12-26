import { LIVE_ABOARD, LIVE_ANSWERED, LIVE_OTHERS, LIVE_REVEAL } from '../data-access/testing/fake-live-api';
import { otherOutcome, secondsLeft, toRoundResult, tripPosition, LATE_DEPARTURE_MS, LiveState, joinNames, ownLine, refreshDelay, withCompanions } from './live-state';

describe('live-state', () => {
  it('les pseudos s\'énumèrent dans la langue de l\'interface', () => {
    expect(joinNames(['Léa', 'Tom', 'Nina'], 'fr')).toBe('Léa, Tom et Nina');
    expect(joinNames(['Léa', 'Tom'], 'en')).toBe('Léa and Tom');
  });

  it('ceux avec qui la partie s\'est jouée : chacun une fois, même parti depuis', () => {
    expect(withCompanions(['Zoé'], LIVE_OTHERS)).toEqual(['Léa', 'Tom', 'Zoé']);
    const met = ['Léa', 'Tom'];
    expect(withCompanions(met, LIVE_OTHERS)).toBe(met);
  });

  it('le joueur a sa ligne parmi les autres, avec son écoute', () => {
    expect(otherOutcome(ownLine(LIVE_REVEAL))).toBe('found');
    expect(ownLine(LIVE_REVEAL).listenedSeconds).toBe(1);
  });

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
    const other = { pseudo: 'Tom', done: true, artistCorrect: true, titleCorrect: true, listenedSeconds: 1, reaction: null };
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

describe('refreshDelay', () => {
  const countdown = (nextInSeconds: number | null, aboard = true): LiveState => ({
    phase: 'countdown', aboard, nextInSeconds, pauseSeconds: 5, waitingForOthers: 0, stop: null, trip: null, durationScores: [], push: false, sequence: 0, riders: [],
  });

  it('vise la fin du compte à rebours quand elle vient avant la relecture habituelle', () => {
    expect(refreshDelay(countdown(1.2), 200, 2000)).toBe(1050);
    expect(refreshDelay(countdown(4), 0, 2000)).toBe(2000);
    expect(refreshDelay(countdown(0.1), 400, 2000)).toBe(100);
  });

  it('redemande chaque seconde quand le morceau se fait attendre', () => {
    expect(refreshDelay(countdown(0), 0, 2000)).toBe(LATE_DEPARTURE_MS);
  });

  it('garde le rythme habituel hors compte à rebours, et hors du train', () => {
    expect(refreshDelay(null, 0, 2000)).toBe(2000);
    expect(refreshDelay(countdown(null), 0, 2000)).toBe(2000);
    expect(refreshDelay(countdown(1, false), 0, 2000)).toBe(2000);
    expect(refreshDelay({ ...countdown(1), phase: 'playing' }, 0, 2000)).toBe(2000);
  });
});

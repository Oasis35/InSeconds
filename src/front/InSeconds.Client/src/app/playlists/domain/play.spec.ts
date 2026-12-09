import { PlayAnswer, toRoundResult, totalOf } from './play';

const ANSWER: PlayAnswer = {
  position: 2, artistCorrect: true, titleCorrect: false, score: 425, listenedSeconds: 1, correctArtist: 'Daft Punk',
  correctTitle: 'Get Lucky', deezerTrackId: 42, coverUrl: null,
};

describe('toRoundResult', () => {
  it('garde le verdict et la réponse, sans statistiques des autres joueurs', () => {
    expect(toRoundResult(ANSWER)).toEqual({
      artistCorrect: true, titleCorrect: false, correctArtist: 'Daft Punk', correctTitle: 'Get Lucky', coverUrl: null,
      listenedSeconds: 1, distribution: [], notFoundCount: 0,
    });
  });
});

describe('totalOf', () => {
  it('additionne les points des morceaux répondus', () => {
    expect(totalOf([ANSWER, { ...ANSWER, position: 3, score: 1000 }])).toBe(1425);
    expect(totalOf([])).toBe(0);
  });
});

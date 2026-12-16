import { PlayAnswer, fastestFind, rankLabel, toRoundResult, toShareTracks, totalOf } from './play';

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

describe('fastestFind', () => {
  it("l'artiste trouvé au plus court palier ; à égalité, le premier morceau", () => {
    const answers = [
      { ...ANSWER, position: 1, listenedSeconds: 3, correctArtist: 'Muse' },
      { ...ANSWER, position: 2, listenedSeconds: 0.5, correctArtist: 'Daft Punk' },
      { ...ANSWER, position: 3, listenedSeconds: 0.5, correctArtist: 'Phoenix' },
    ];
    expect(fastestFind(answers)).toEqual({ artist: 'Daft Punk', seconds: 0.5 });
  });

  it("un artiste raté ne compte pas, et rien n'est dit sans artiste trouvé", () => {
    expect(fastestFind([{ ...ANSWER, artistCorrect: false, titleCorrect: true, listenedSeconds: 0.5 }])).toBeNull();
    expect(fastestFind([])).toBeNull();
  });
});

describe('toShareTracks', () => {
  it("un morceau par ligne, dans l'ordre de la partie, avec ce qui est trouvé et le palier", () => {
    const shared = toShareTracks([{ ...ANSWER, position: 2, artistCorrect: false, titleCorrect: false, listenedSeconds: 10 }, { ...ANSWER, position: 1, listenedSeconds: 0.5 }]);
    expect(shared).toEqual([
      { artistCorrect: true, titleCorrect: false, listenedSeconds: 0.5 },
      { artistCorrect: false, titleCorrect: false, listenedSeconds: 10 },
    ]);
  });
});

describe('rankLabel', () => {
  it('écrit la place en français et en anglais, onze à treize compris', () => {
    expect([1, 2, 7].map(r => rankLabel(r, 'fr'))).toEqual(['1er', '2e', '7e']);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(r => rankLabel(r, 'en'))).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
  });
});

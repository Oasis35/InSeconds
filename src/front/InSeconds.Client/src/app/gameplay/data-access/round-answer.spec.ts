import { vi } from 'vitest';
import { SoundService } from '../../core/sound/sound.service';
import { RoundAnswerHost, applyAnswerOutcome } from './round-answer';
import { TrackRoundStore } from './track-round.store';

interface Answered {
  readonly position: number;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly score: number;
}

function makeHost(initial: readonly Answered[]) {
  let results = initial;
  const round = { retryOffered: vi.fn(), reveal: vi.fn() };
  const sounds = { play: vi.fn() };
  const host: RoundAnswerHost<Answered> = {
    round: round as unknown as InstanceType<typeof TrackRoundStore>,
    sounds: sounds as unknown as SoundService,
    results: () => results,
    setResults: next => (results = next),
  };
  return { host, round, sounds, results: () => results };
}

describe('applyAnswerOutcome', () => {
  it('piège 51 : une seconde tentative offerte ne compte ni ne révèle rien, la manche rend la saisie', () => {
    const { host, round, sounds, results } = makeHost([]);

    applyAnswerOutcome(host, { kind: 'retry', artistFound: true, titleFound: false });

    expect(round.retryOffered).toHaveBeenCalledWith({ artistFound: true, titleFound: false });
    expect(round.reveal).not.toHaveBeenCalled();
    expect(results()).toEqual([]);
    expect(sounds.play).toHaveBeenCalledTimes(1);
  });

  it('un morceau corrigé entre dans les résultats et la manche le révèle', () => {
    const { host, round, sounds, results } = makeHost([{ position: 1, artistCorrect: true, titleCorrect: true, score: 1000 }]);
    const answered: Answered = { position: 2, artistCorrect: true, titleCorrect: false, score: 400 };

    applyAnswerOutcome(host, { kind: 'answered', answered });

    expect(results().map(r => r.position)).toEqual([1, 2]);
    expect(round.reveal).toHaveBeenCalledTimes(1);
    expect(round.retryOffered).not.toHaveBeenCalled();
    expect(sounds.play).toHaveBeenCalledTimes(1);
  });

  it('une réponse rendue deux fois pour la même position remplace la première', () => {
    const { host, results } = makeHost([{ position: 1, artistCorrect: false, titleCorrect: false, score: 0 }]);

    applyAnswerOutcome(host, { kind: 'answered', answered: { position: 1, artistCorrect: true, titleCorrect: true, score: 1000 } });

    expect(results()).toEqual([{ position: 1, artistCorrect: true, titleCorrect: true, score: 1000 }]);
  });
});

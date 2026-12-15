import { ResumedRound, RoundSettings, roundConfigOf } from './round-config';

const SETTINGS: RoundSettings = {
  allowedDurationsSeconds: [0.5, 1, 5],
  durationScores: [{ seconds: 0.5, score: 1000 }, { seconds: 1, score: 850 }, { seconds: 5, score: 250 }],
  retryScorePercent: 70,
};

const REFRESH = () => Promise.resolve('https://cdn.test/fresh.mp3');

function build(over: { previewUrl?: string | null; resumed?: ResumedRound | null } = {}) {
  return roundConfigOf({
    position: 3,
    previewUrl: over.previewUrl === undefined ? 'https://cdn.test/3.mp3' : over.previewUrl,
    waveform: { waveformInBrowser: true },
    settings: SETTINGS,
    resumed: over.resumed ?? null,
    refreshPreviewUrl: REFRESH,
  });
}

describe('roundConfigOf', () => {
  it('une manche qui démarre : les paliers du mode, rien repris', () => {
    const config = build();

    expect(config.trackId).toBe(3);
    expect(config.previewUrl).toBe('https://cdn.test/3.mp3');
    expect(config.listen.steps).toEqual([0.5, 1, 5]);
    expect(config.listen.extendable).toBe(true);
    expect(config.listenedFloor).toBeNull();
    expect(config.failedAttempts).toBe(0);
    expect(config.retryVerdict).toBeNull();
    expect(config.refreshPreviewUrl).toBe(REFRESH);
  });

  it('les points en jeu suivent le barème, et la seconde tentative son pourcentage', () => {
    const { stake } = build().listen;

    expect(stake?.(1, false)).toBe(850);
    expect(stake?.(1, true)).toBe(595);
  });

  it('la forme d\'onde est celle que le mode donne', () => {
    expect(build().waveformInBrowser).toBe(true);
    const fromApi = roundConfigOf({ position: 1, previewUrl: 'x', waveform: { waveform: 'AAEC' }, settings: SETTINGS, resumed: null, refreshPreviewUrl: REFRESH });
    expect(fromApi.waveform).toBe('AAEC');
    expect(fromApi.waveformInBrowser).toBeUndefined();
  });

  it('un morceau sans extrait (vide ou absent) devient null', () => {
    expect(build({ previewUrl: '' }).previewUrl).toBeNull();
    expect(build({ previewUrl: null }).previewUrl).toBeNull();
    expect(build({ previewUrl: undefined }).previewUrl).toBe('https://cdn.test/3.mp3');
  });

  it('piège 35 : une reprise garde le plancher d\'écoute, jamais un plancher de zéro', () => {
    const resumed: ResumedRound = { listenedSeconds: 5, failedAttempts: 0, artistFound: false, titleFound: false };

    expect(build({ resumed }).listenedFloor).toBe(5);
    expect(build({ resumed: { ...resumed, listenedSeconds: 0 } }).listenedFloor).toBeNull();
  });

  it('piège 51 : une reprise à la seconde tentative rend ce qui était juste', () => {
    const config = build({ resumed: { listenedSeconds: 1, failedAttempts: 1, artistFound: true, titleFound: false } });

    expect(config.failedAttempts).toBe(1);
    expect(config.retryVerdict).toEqual({ artistFound: true, titleFound: false });
  });
});

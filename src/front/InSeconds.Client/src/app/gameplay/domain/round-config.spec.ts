import { ResumedRound, RoundSettings, roundConfigOf } from './round-config';

const SETTINGS: RoundSettings = {
  allowedDurationsSeconds: [0.5, 1, 5],
  durationScores: [{ seconds: 0.5, score: 1000 }, { seconds: 1, score: 850 }, { seconds: 5, score: 250 }],
  retryScorePercent: 70,
};

const REFRESH = () => Promise.resolve('https://cdn.test/fresh.mp3');

function build(over: { previewUrl?: string | null; resumed?: ResumedRound | null; deviceListenedSeconds?: number } = {}) {
  return roundConfigOf({
    position: 3,
    previewUrl: over.previewUrl === undefined ? 'https://cdn.test/3.mp3' : over.previewUrl,
    waveform: { waveformInBrowser: true },
    settings: SETTINGS,
    resumed: over.resumed ?? null,
    deviceListenedSeconds: over.deviceListenedSeconds ?? 0,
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
    const fromApi = roundConfigOf({ position: 1, previewUrl: 'x', waveform: { waveform: 'AAEC' }, settings: SETTINGS, resumed: null, deviceListenedSeconds: 0, refreshPreviewUrl: REFRESH });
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

  it('piège 35 : une écoute que le serveur n\'a pas reçue compte aussi, la plus longue des deux gagne', () => {
    const resumed: ResumedRound = { listenedSeconds: 1, failedAttempts: 0, artistFound: false, titleFound: false };

    expect(build({ resumed: null, deviceListenedSeconds: 1 }).listenedFloor).toBe(1);
    expect(build({ resumed, deviceListenedSeconds: 5 }).listenedFloor).toBe(5);
    expect(build({ resumed: { ...resumed, listenedSeconds: 5 }, deviceListenedSeconds: 1 }).listenedFloor).toBe(5);
    expect(build({ resumed: null, deviceListenedSeconds: 0 }).listenedFloor).toBeNull();
  });

  it('une écoute de l\'appareil au-delà du dernier palier laisse ce palier jouable', () => {
    expect(build({ deviceListenedSeconds: 30 }).listenedFloor).toBe(5);
  });

  it('piège 51 : une reprise à la seconde tentative rend ce qui était juste', () => {
    const config = build({ resumed: { listenedSeconds: 1, failedAttempts: 1, artistFound: true, titleFound: false } });

    expect(config.failedAttempts).toBe(1);
    expect(config.retryVerdict).toEqual({ artistFound: true, titleFound: false });
  });
});

describe('roundConfigOf, palier gardé', () => {
  const input = {
    position: 1, previewUrl: 'x', waveform: {}, deviceListenedSeconds: 0, refreshPreviewUrl: () => Promise.resolve(null),
    settings: { allowedDurationsSeconds: [0.5, 5], durationScores: [], retryScorePercent: 70 },
  };
  const resumed = { listenedSeconds: 5, artistFound: true, titleFound: false, failedSeconds: 0.5 };

  it('à la reprise, « Garder » reste au palier du premier essai', () => {
    expect(roundConfigOf({ ...input, resumed: { ...resumed, failedAttempts: 1 } }).keptSeconds).toBe(0.5);
    expect(roundConfigOf({ ...input, resumed: { ...resumed, failedAttempts: 0 } }).keptSeconds).toBeNull();
  });
});

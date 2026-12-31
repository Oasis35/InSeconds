import { AudioPreviewPlayer } from '../../core/audio-preview/audio-preview.player';
import { listenToKey } from './artist-track-listening';

describe('listenToKey', () => {
  const player = (url: string | null) => ({ listen: vi.fn(async () => undefined), key: () => 'k', url: () => url, stop: vi.fn() });

  it('rend vrai quand une adresse est là, faux et arrête sinon', async () => {
    const ok = player('https://cdn/a.mp3');
    expect(await listenToKey(ok as unknown as AudioPreviewPlayer, 'k', async () => 'https://cdn/a.mp3')).toBe(true);
    expect(ok.stop).not.toHaveBeenCalled();

    const ko = player(null);
    expect(await listenToKey(ko as unknown as AudioPreviewPlayer, 'k', async () => null)).toBe(false);
    expect(ko.stop).toHaveBeenCalled();
  });
});

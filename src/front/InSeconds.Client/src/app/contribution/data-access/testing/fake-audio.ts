import { PreviewAudio } from '../../../core/audio-preview/audio-preview.player';

/** Un faux élément audio pour les specs des écrans d'écoute des contributeurs. */
export class FakeAudio implements PreviewAudio {
  paused = true;
  currentTime = 0;
  duration = 30;
  onended: ((event: Event) => unknown) | null = null;
  readonly play = vi.fn<() => Promise<void>>(() => { this.paused = false; return Promise.resolve(); });
  readonly pause = vi.fn(() => { this.paused = true; });
  constructor(readonly url: string) {}
}

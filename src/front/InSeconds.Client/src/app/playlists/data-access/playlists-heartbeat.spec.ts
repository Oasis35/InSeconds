import { TestBed } from '@angular/core/testing';
import { PLAYLISTS_HEARTBEAT_IDLE_MS, PLAYLISTS_HEARTBEAT_MS, startPlaylistsHeartbeat } from './playlists-heartbeat';

describe('startPlaylistsHeartbeat', () => {
  let visibility: DocumentVisibilityState;
  let ticks: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    vi.useFakeTimers();
    visibility = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    ticks = vi.fn<() => void>();
    TestBed.runInInjectionContext(() => startPlaylistsHeartbeat(() => ticks()));
  });

  afterEach(() => {
    delete (document as { visibilityState?: unknown }).visibilityState;
    vi.useRealTimers();
  });

  it('relit toutes les 60 secondes tant que l\'onglet est visible', () => {
    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS * 3);

    expect(ticks).toHaveBeenCalledTimes(3);
  });

  it('ne relit pas quand l\'onglet est caché', () => {
    visibility = 'hidden';

    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS * 3);

    expect(ticks).not.toHaveBeenCalled();
  });

  it('relit tout de suite au retour sur l\'onglet, après une vraie absence', () => {
    visibility = 'hidden';
    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS * 2);
    visibility = 'visible';

    document.dispatchEvent(new Event('visibilitychange'));

    expect(ticks).toHaveBeenCalledTimes(1);
  });

  it('ne relit pas deux fois à quelques secondes d\'écart', () => {
    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(ticks).toHaveBeenCalledTimes(1);
  });

  it('s\'arrête après 10 minutes sans interaction, et reprend à la première interaction', () => {
    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_IDLE_MS + PLAYLISTS_HEARTBEAT_MS * 5);
    const beforeIdle = ticks.mock.calls.length;
    // Le battement a cessé : 10 minutes sans interaction, plus rien.
    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS * 5);
    expect(ticks).toHaveBeenCalledTimes(beforeIdle);

    document.dispatchEvent(new Event('pointerdown'));

    expect(ticks).toHaveBeenCalledTimes(beforeIdle + 1);
  });

  it('une interaction repousse la pause', () => {
    for (let i = 0; i < 12; i++) {
      vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS);
      document.dispatchEvent(new Event('pointerdown'));
    }

    expect(ticks).toHaveBeenCalledTimes(12);
  });

  it('s\'arrête avec son composant', () => {
    TestBed.resetTestingModule();

    vi.advanceTimersByTime(PLAYLISTS_HEARTBEAT_MS * 3);
    document.dispatchEvent(new Event('visibilitychange'));

    expect(ticks).not.toHaveBeenCalled();
  });
});

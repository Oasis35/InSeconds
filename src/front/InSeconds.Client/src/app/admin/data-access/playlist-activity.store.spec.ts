import { TestBed } from '@angular/core/testing';
import { PlaylistActivityStore } from './playlist-activity.store';
import { problem } from './testing/fake-catalogue-api';
import { fakeAdminPlaylistsApi, provideAdminPlaylistsApiFake } from './testing/fake-admin-playlists-api';

describe('PlaylistActivityStore', () => {
  it('lit la fréquentation ; un échec garde l\'erreur, une relecture l\'efface', async () => {
    const activity = { today: { day: '2026-12-27', games: 1, finished: 0, players: 1, extra: 0 }, days: [] };
    const api = fakeAdminPlaylistsApi({ activity: vi.fn().mockRejectedValueOnce(problem(500, 'internal')).mockResolvedValue(activity) });
    TestBed.configureTestingModule({ providers: [provideAdminPlaylistsApiFake(api), PlaylistActivityStore] });
    const store = TestBed.inject(PlaylistActivityStore);

    await store.load();
    expect(store.error()?.code).toBe('internal');
    expect(store.activity()).toBeNull();

    await store.load();
    expect(store.error()).toBeNull();
    expect(store.activity()).toEqual(activity);
  });
});

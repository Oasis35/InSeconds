import { TestBed } from '@angular/core/testing';
import { PlayerPlaylists } from '../domain/player-modes';
import { AdminPlayerModesStore } from './player-modes.store';
import { fakeAdminLiveApi, playerLive, provideAdminLiveApiFake } from './testing/fake-admin-live-api';
import { fakeAdminPlaylistsApi, playerPlaylists, provideAdminPlaylistsApiFake } from './testing/fake-admin-playlists-api';

describe('AdminPlayerModesStore', () => {
  const live = fakeAdminLiveApi(undefined, async () => playerLive({ games: 2 }));

  function create(forPlayer: (playerId: string) => Promise<PlayerPlaylists>) {
    TestBed.configureTestingModule({ providers: [AdminPlayerModesStore, provideAdminLiveApiFake(live), provideAdminPlaylistsApiFake(fakeAdminPlaylistsApi({ forPlayer: vi.fn(forPlayer) }))] });
    return TestBed.inject(AdminPlayerModesStore);
  }

  it('lit les deux modes d\'un compte', async () => {
    const store = create(async () => playerPlaylists({ games: 3 }));
    await store.show('a');
    expect([store.playlists()?.games, store.live()?.games]).toEqual([3, 2]);
    expect([store.playlistsStatus(), store.liveStatus()]).toEqual(['done', 'done']);
  });

  it('l\'échec d\'un mode n\'efface pas l\'autre', async () => {
    const store = create(() => Promise.reject(new Error('panne')));
    await store.show('a');
    expect([store.playlistsStatus(), store.liveStatus()]).toEqual(['error', 'done']);
    expect(store.live()?.games).toBe(2);
  });

  it('la réponse tardive du compte d\'avant est ignorée', async () => {
    let release!: () => void;
    const store = create(id => (id === 'a' ? new Promise(resolve => { release = () => resolve(playerPlaylists({ games: 99 })); }) : Promise.resolve(playerPlaylists({ games: 1 }))));
    const first = store.show('a');
    await store.show('b');
    release();
    await first;
    expect(store.playlists()?.games).toBe(1);
  });

  it('sans compte, rien n\'est lu', async () => {
    const store = create(async () => playerPlaylists());
    await store.show(null);
    expect([store.playlists(), store.playlistsStatus()]).toEqual([null, 'loading']);
  });
});

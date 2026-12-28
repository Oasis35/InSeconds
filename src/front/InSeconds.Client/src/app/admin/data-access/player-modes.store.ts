import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { PlayerLive, PlayerPlaylists } from '../domain/player-modes';
import { AdminLiveApi } from './live.api';
import { AdminPlaylistsApi } from './playlists.api';

export type ModeReadStatus = 'loading' | 'error' | 'done';

interface PlayerModesState {
  playlists: PlayerPlaylists | null;
  playlistsStatus: ModeReadStatus;
  live: PlayerLive | null;
  liveStatus: ModeReadStatus;
}

const EMPTY: PlayerModesState = { playlists: null, playlistsStatus: 'loading', live: null, liveStatus: 'loading' };

/**
 * Ce qu'un joueur a fait des autres modes que le Défi du jour (la page d'un joueur fournit son instance). Chaque mode a sa route et son état : l'échec de
 * l'un n'efface pas l'autre.
 */
export const AdminPlayerModesStore = signalStore(
  withState<PlayerModesState>(EMPTY),
  withMethods((store, playlistsApi = inject(AdminPlaylistsApi), liveApi = inject(AdminLiveApi)) => {
    let latest = 0;
    return {
      /** Lit les modes de ce compte ; les chiffres du compte d'avant s'effacent aussitôt. `null` : aucun compte. */
      async show(playerId: string | null): Promise<void> {
        const mine = ++latest;
        patchState(store, EMPTY);
        if (playerId === null) return;
        const put = (state: Partial<PlayerModesState>) => {
          if (mine === latest) patchState(store, state);
        };
        await Promise.all([
          playlistsApi.forPlayer(playerId).then(playlists => put({ playlists, playlistsStatus: 'done' }), () => put({ playlistsStatus: 'error' })),
          liveApi.forPlayer(playerId).then(live => put({ live, liveStatus: 'done' }), () => put({ liveStatus: 'error' })),
        ]);
      },
    };
  }),
);

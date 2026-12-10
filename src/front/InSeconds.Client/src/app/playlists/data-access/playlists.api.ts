import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { PlaylistChallengeResponse, PlaylistsClient } from '../../api/playlists/api.generated';
import { toAppError } from '../../core/errors/app-error';
import { CreatedChallenge } from '../domain/challenge';

/** Les refus que l'écran de création connaît : ils deviennent des issues, pas des erreurs. */
const REFUSALS = ['not_allowed', 'invalid_playlist', 'playlist_not_found', 'not_enough_tracks', 'limit_reached', 'deezer_unavailable', 'spotify_unavailable', 'challenge_not_found'] as const;
export type PlaylistsRefusal = (typeof REFUSALS)[number] | 'too_many_requests';

/** Une création ou un nouveau tirage : réussi avec le défi, refusé pour une raison connue, ou en erreur. */
export type CreateOutcome =
  | { readonly kind: 'ok'; readonly challenge: CreatedChallenge }
  | { readonly kind: PlaylistsRefusal }
  | { readonly kind: 'error' };

/**
 * Adaptateur de l'API du module Playlists : seule porte d'entrée vers le client généré (`api/playlists`). Il rend des types du domaine et des
 * promesses. Le texte collé par le joueur n'est jamais gardé ni remonté.
 */
@Injectable()
export class PlaylistsApi {
  private readonly client = inject(PlaylistsClient);

  /** Crée un défi sur la playlist collée : Deezer (lien, lien court ou identifiant) ou Spotify (lien). */
  create(playlist: string): Promise<CreateOutcome> {
    return this.write(() => firstValueFrom(this.client.createPlaylistChallenge({ playlist: playlist.trim() })));
  }

  /** « Tirer 5 autres » : un nouveau défi, un nouveau lien, sur la même playlist. Réservé au créateur du défi. */
  redraw(code: string): Promise<CreateOutcome> {
    return this.write(() => firstValueFrom(this.client.redrawPlaylistChallenge(code)));
  }

  private async write(call: () => Promise<PlaylistChallengeResponse>): Promise<CreateOutcome> {
    try {
      return { kind: 'ok', challenge: toChallenge(await call()) };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }
}

async function refusalOf(error: unknown): Promise<PlaylistsRefusal | null> {
  const code = (await toAppError(error)).code;
  if (code === 'common.too_many_requests') return 'too_many_requests';
  return REFUSALS.find(refusal => code === `playlists.${refusal}`) ?? null;
}

function toChallenge(response: PlaylistChallengeResponse): CreatedChallenge {
  return {
    code: response.code, title: response.playlistTitle, coverUrl: response.playlistCoverUrl ?? null,
    playableTracks: response.playableTracks, seenTracks: response.seenTracks, smallPlaylist: response.smallPlaylist,
    sourceTracks: response.sourceTracks ?? null, sourceCapped: response.sourceCapped ?? false,
  };
}

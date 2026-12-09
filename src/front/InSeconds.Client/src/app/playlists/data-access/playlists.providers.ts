import { Provider } from '@angular/core';
import { PLAYLISTS_API_BASE_URL, PlaylistsClient } from '../../api/playlists/api.generated';
import { environment } from '../../../environments/environment';
import { PlaylistPlayApi } from './playlist-play.api';
import { PlaylistsApi } from './playlists.api';

/**
 * L'adresse de l'API, le client généré et l'adaptateur des défis sur playlist, fournis par les **routes** qui s'en servent (`/playlists`),
 * jamais à la racine : le client resterait dans le bundle initial.
 */
export function providePlaylistsApi(): Provider[] {
  return [{ provide: PLAYLISTS_API_BASE_URL, useValue: environment.apiUrl }, PlaylistsClient, PlaylistsApi, PlaylistPlayApi];
}

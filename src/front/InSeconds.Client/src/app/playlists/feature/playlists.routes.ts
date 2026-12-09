import { Routes } from '@angular/router';
import { providePlaylistsApi } from '../data-access/playlists.providers';
import { NewChallengePage } from './new-challenge/new-challenge.page';

/**
 * Les défis sur playlist, chargés à la demande avec leur client d'API : la création (`/playlists/new`, réservée aux testeurs au lancement : le
 * serveur décide). Le jeu par le lien (`/p/<code>`) arrive à part.
 */
export const PLAYLISTS_ROUTES: Routes = [
  {
    path: '',
    providers: [providePlaylistsApi()],
    children: [{ path: 'new', component: NewChallengePage }],
  },
];

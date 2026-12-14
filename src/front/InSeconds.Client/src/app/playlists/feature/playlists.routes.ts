import { Routes } from '@angular/router';
import { providePlaylistsApi } from '../data-access/playlists.providers';
import { provideGameplay } from '../../gameplay/feature/provide-gameplay';
import { autoStartResolver } from '../data-access/auto-start.resolver';
import { NewChallengePage } from './new-challenge/new-challenge.page';
import { PlayPage } from './play/play.page';

/**
 * Les défis sur playlist, chargés à la demande avec leur client d'API : la création (`/playlists/new`, réservée aux testeurs au lancement : le
 * serveur décide).
 */
export const PLAYLISTS_ROUTES: Routes = [
  {
    path: '',
    providers: [providePlaylistsApi()],
    children: [{ path: 'new', component: NewChallengePage }],
  },
];

/**
 * Le jeu par le lien (`/p/<code>`), ouvert à qui a le lien (invité compris) : il fournit aussi le lecteur audio et la forme d'onde (`provideGameplay()`),
 * que la création n'embarque pas. Les stores de la manche sont ceux de la page.
 */
export const PLAYLIST_PLAY_ROUTES: Routes = [
  {
    path: '',
    providers: [providePlaylistsApi(), provideGameplay()],
    children: [{ path: ':code', component: PlayPage, resolve: { autoStart: autoStartResolver } }],
  },
];

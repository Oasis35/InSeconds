import { Routes } from '@angular/router';
import { providePlaylistsApi } from '../data-access/playlists.providers';
import { provideGameplay } from '../../gameplay/feature/provide-gameplay';
import { autoStartResolver } from '../data-access/auto-start.resolver';
import { EditPlaylistPage } from './edit-playlist/edit-playlist.page';
import { NewChallengePage } from './new-challenge/new-challenge.page';
import { GroupHistoryPage } from './group-history/group-history.page';
import { PlayPage } from './play/play.page';

/**
 * Les défis sur playlist, chargés à la demande avec leur client d'API : la création (`/playlists/new`, ouverte aux comptes
 * qui y ont accès : le serveur décide).
 */
export const PLAYLISTS_ROUTES: Routes = [
  {
    path: '',
    providers: [providePlaylistsApi()],
    children: [{ path: 'new', component: NewChallengePage }, { path: ':code/edit', component: EditPlaylistPage }],
  },
];

/** L'historique des défis de groupe (`/history/groups`, un écran de l'onglet Historique), chargé à la demande avec le client d'API des playlists. */
export const PLAYLISTS_HISTORY_ROUTES: Routes = [
  {
    path: '',
    providers: [providePlaylistsApi()],
    children: [{ path: '', component: GroupHistoryPage }],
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

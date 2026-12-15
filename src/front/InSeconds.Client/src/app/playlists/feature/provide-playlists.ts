import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { playlistsTileShown } from './home-entry/playlists-tile-shown';

/** Ce que le domaine `playlists` branche dans l'app au démarrage, chargé à la demande : la tuile « Blind test maison » de l'accueil, rangée par `HOME_ENTRY_ORDER`. Une fois le défi du jour fait, la tuile passe devant le résultat et porte la prochaine action (`leadsWhenChallengesDone`). */
export function providePlaylists(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.playlists, leadsWhenChallengesDone: () => playlistsTileShown(), load: () => import('./home-entry/playlists-home-entry.component').then(m => m.PlaylistsHomeEntryComponent) } },
  ]);
}

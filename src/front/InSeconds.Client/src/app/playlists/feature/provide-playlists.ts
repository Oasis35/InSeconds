import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { HEADER_BELL } from '../../core/shell/header-bell-slot/header-bell-slot';
import { HISTORY_ENTRIES } from '../../core/shell/history-entries/history-entries';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';

/** Ce que le domaine `playlists` branche dans l'app au démarrage, chargé à la demande : la rubrique « Tes défis » et la tuile « Blind test maison » de l'accueil, rangées par `HOME_ENTRY_ORDER`, la cloche de l'en-tête et l'entrée de l'Historique. */
export function providePlaylists(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.challenges, load: () => import('./challenges-entry/challenges-entry.component').then(m => m.ChallengesEntryComponent) } },
    { provide: HEADER_BELL, useValue: { load: () => import('./header-bell/challenge-bell.component').then(m => m.ChallengeBellComponent) } },
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.playlists, load: () => import('./home-entry/playlists-home-entry.component').then(m => m.PlaylistsHomeEntryComponent) } },
    { provide: HISTORY_ENTRIES, multi: true, useValue: { order: 20, load: () => import('./history-entry/group-history-entry.component').then(m => m.GroupHistoryEntryComponent) } },
  ]);
}

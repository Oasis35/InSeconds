import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { BELL_NEWS } from '../../core/shell/header-bell/bell-parts';
import { HISTORY_ENTRIES } from '../../core/shell/history-entries/history-entries';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { PLAYLISTS_ACCESS } from '../domain/access';

/** Ce que le domaine `playlists` branche dans l'app au démarrage, chargé à la demande : la rubrique « Tes défis » et la tuile « Blind test maison » de l'accueil, rangées par `HOME_ENTRY_ORDER`, les nouvelles de la cloche et l'entrée de l'Historique. */
export function providePlaylists(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.challenges, load: () => import('./challenges-entry/challenges-entry.component').then(m => m.ChallengesEntryComponent) } },
    { provide: BELL_NEWS, useValue: { permission: PLAYLISTS_ACCESS, load: () => import('./bell-news/challenge-bell-news').then(m => m.ChallengeBellNews) }, multi: true },
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.playlists, load: () => import('./home-entry/playlists-home-entry.component').then(m => m.PlaylistsHomeEntryComponent) } },
    { provide: HISTORY_ENTRIES, multi: true, useValue: { order: 20, load: () => import('./history-entry/group-history-entry.component').then(m => m.GroupHistoryEntryComponent) } },
  ]);
}

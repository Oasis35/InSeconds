import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';

/** Ce que le domaine `live` branche dans l'app au démarrage, chargé à la demande : son bouton de l'accueil, juste sous la carte du défi. */
export function provideLive(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.live, load: () => import('./home-entry/live-home-entry.component').then(m => m.LiveHomeEntryComponent) } },
  ]);
}

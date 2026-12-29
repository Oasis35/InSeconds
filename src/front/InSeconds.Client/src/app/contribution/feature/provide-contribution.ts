import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { BAR_CONTRIBUTE } from '../../core/shell/bar-contribute-slot/bar-contribute-slot';

/** Ce que le domaine `contribution` branche dans l'app au démarrage, chargé à la demande : l'onglet « Contribuer » de la barre du bas (`BAR_CONTRIBUTE`) et l'invitation de l'accueil. */
export function provideContribution(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: BAR_CONTRIBUTE, useValue: { load: () => import('./bar-entry/contribute-tab.component').then(m => m.ContributeTabComponent) } },
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.contribute, load: () => import('./home-entry/contribute-home-entry.component').then(m => m.ContributeHomeEntryComponent) } },
  ]);
}

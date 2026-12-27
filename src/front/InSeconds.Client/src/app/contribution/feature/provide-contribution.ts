import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { HEADER_CONTRIBUTE } from '../../core/shell/header-contribute-slot/header-contribute-slot';

/** Ce que le domaine `contribution` branche dans l'app au démarrage, chargé à la demande : le bouton « Contribuer » de l'en-tête (`HEADER_CONTRIBUTE`) et l'invitation de l'accueil. */
export function provideContribution(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HEADER_CONTRIBUTE, useValue: { load: () => import('./header-entry/contribute-link.component').then(m => m.ContributeLinkComponent) } },
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.contribute, load: () => import('./home-entry/contribute-home-entry.component').then(m => m.ContributeHomeEntryComponent) } },
  ]);
}

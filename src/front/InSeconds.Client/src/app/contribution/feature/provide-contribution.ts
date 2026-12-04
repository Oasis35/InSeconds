import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';
import { HEADER_CONTRIBUTE } from '../../core/shell/header-contribute-slot/header-contribute-slot';

/** Ce que le domaine `contribution` branche dans l'app au démarrage, chargé à la demande : le bouton « Contribuer » de l'en-tête (`HEADER_CONTRIBUTE`). */
export function provideContribution(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HEADER_CONTRIBUTE, useValue: { load: () => import('./header-entry/contribute-link.component').then(m => m.ContributeLinkComponent) } },
  ]);
}

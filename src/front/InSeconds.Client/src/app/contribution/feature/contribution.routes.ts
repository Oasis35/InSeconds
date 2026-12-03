import { Routes } from '@angular/router';
import { provideContributionApi } from '../data-access/contribution.providers';
import { contributorGuard } from './contribution.guards';
import { ProposerPage } from './proposer/proposer.page';

/** `/contribuer`, chargé à la demande avec son client d'API, réservé au droit `catalogue.contribute` (le serveur le vérifie aussi). */
export const CONTRIBUTION_ROUTES: Routes = [
  {
    path: '',
    canActivate: [contributorGuard],
    providers: [provideContributionApi()],
    children: [{ path: '', component: ProposerPage }],
  },
];

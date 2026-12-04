import { Routes } from '@angular/router';
import { provideContributionApi } from '../data-access/contribution.providers';
import { contributorGuard } from './contribution.guards';
import { ProposerPage } from './proposer/proposer.page';
import { VoterPage } from './voter/voter.page';

/** `/contribuer` (Proposer) et `/contribuer/voter` (À voter), chargés à la demande avec leur client d'API, réservés au droit `catalogue.contribute` (le serveur le vérifie aussi). */
export const CONTRIBUTION_ROUTES: Routes = [
  {
    path: '',
    canActivate: [contributorGuard],
    providers: [provideContributionApi()],
    children: [
      { path: '', component: ProposerPage },
      { path: 'voter', component: VoterPage },
    ],
  },
];

import { Routes } from '@angular/router';
import { provideGameplay } from '../../gameplay/feature/provide-gameplay';
import { provideLiveApi } from '../data-access/live.providers';
import { LivePage } from './live/live.page';

/** `/live`, chargé à la demande avec son client d'API et le lecteur de la manche. Réservé aux testeurs : le serveur décide, la page dit le refus. */
export const LIVE_ROUTES: Routes = [{ path: '', component: LivePage, providers: [provideLiveApi(), provideGameplay()] }];

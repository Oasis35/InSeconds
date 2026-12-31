import { inject } from '@angular/core';
import { RedirectFunction, Router, Routes } from '@angular/router';
import { translationBundle } from './core/i18n/translation-bundle.resolver';

/**
 * Redirection qui garde la query string et le fragment : un lien magique
 * (`/login/verify?token=…`) ou un paramètre de campagne (`?utm_source=…`) survivent au passage
 * vers les routes actuelles.
 */
export function redirectKeepingQuery(target: string): RedirectFunction {
  return ({ queryParams, fragment }) =>
    inject(Router).createUrlTree([target], { queryParams, fragment: fragment ?? undefined });
}

/** `/daily/archive/<jour>` : même page sous `/history`, query string et fragment gardés. */
export function redirectHistoryLink(base: string): RedirectFunction {
  return ({ params, queryParams, fragment }) =>
    inject(Router).createUrlTree([base, params['date'] ?? params['id']], { queryParams, fragment: fragment ?? undefined });
}

export const routes: Routes = [

  // Anciennes adresses : tous les liens existants (partages, favoris, emails) restent valables.
  { path: 'blindtest', pathMatch: 'full', redirectTo: redirectKeepingQuery('/') },
  { path: 'login', pathMatch: 'full', redirectTo: redirectKeepingQuery('/account/login') },
  { path: 'login/verify', pathMatch: 'full', redirectTo: redirectKeepingQuery('/account/login/verify') },
  { path: 'profile', pathMatch: 'full', redirectTo: redirectKeepingQuery('/account/profile') },
  { path: 'profile/confirm-email', pathMatch: 'full', redirectTo: redirectKeepingQuery('/account/confirm-email') },
  { path: 'confidentialite', pathMatch: 'full', redirectTo: redirectKeepingQuery('/privacy') },
  { path: 'mentions-legales', pathMatch: 'full', redirectTo: redirectKeepingQuery('/legal') },
  { path: 'legal-notice', pathMatch: 'full', redirectTo: redirectKeepingQuery('/legal') },
  // L'historique et les réponses des jours passés sont sous `/history`, un onglet de la barre du bas.
  { path: 'daily/history', pathMatch: 'full', redirectTo: redirectKeepingQuery('/history/daily') },
  { path: 'daily/archive', pathMatch: 'full', redirectTo: redirectKeepingQuery('/history/daily/latest') },
  { path: 'daily/archive/:date', pathMatch: 'full', redirectTo: redirectHistoryLink('/history/daily') },

  // Domaines : chacun remplace sa page d'attente par ses routes (chargées à la demande, avec leurs stores).
  { path: 'history', pathMatch: 'full', redirectTo: redirectKeepingQuery('/history/daily') },
  { path: 'history/groups', loadChildren: () => import('./playlists/feature/playlists.routes').then(m => m.PLAYLISTS_HISTORY_ROUTES) },
  { path: 'history/daily', loadChildren: () => import('./daily/feature/daily.routes').then(m => m.DAILY_HISTORY_ROUTES) },
  { path: 'ranking', loadChildren: () => import('./social/feature/social.routes').then(m => m.SOCIAL_ROUTES) },
  { path: 'playlists', loadChildren: () => import('./playlists/feature/playlists.routes').then(m => m.PLAYLISTS_ROUTES) },
  { path: 'p', loadChildren: () => import('./playlists/feature/playlists.routes').then(m => m.PLAYLIST_PLAY_ROUTES) },
  { path: 'live', loadChildren: () => import('./live/feature/live.routes').then(m => m.LIVE_ROUTES) },
  { path: 'account', loadChildren: () => import('./account/feature/account.routes').then(m => m.ACCOUNT_ROUTES) },
  { path: 'contribuer', loadChildren: () => import('./contribution/feature/contribution.routes').then(m => m.CONTRIBUTION_ROUTES) },
  { path: 'admin', resolve: { texts: translationBundle('admin') }, loadChildren: () => import('./admin/feature/admin.routes').then(m => m.ADMIN_ROUTES) },
  { path: 'legal', loadComponent: () => import('./core/shell/legal/legal.page').then(m => m.LegalPage) },
  { path: 'privacy', resolve: { texts: translationBundle('privacy') }, loadComponent: () => import('./core/shell/privacy/privacy.page').then(m => m.PrivacyPage) },
  { path: 'how-it-works', loadComponent: () => import('./core/shell/how-it-works/how-it-works.page').then(m => m.HowItWorksPage) },
  // La racine (l'accueil) et `/daily` (la manche) vont au même domaine, sous une coquille commune. Cette route vide vient après toutes les
  // autres : le routeur charge ses enfants pour essayer de la faire correspondre, et `/legal`, `/history`... ne doivent pas payer ce chargement.
  { path: '', loadChildren: () => import('./daily/feature/daily.routes').then(m => m.DAILY_ROUTES) },

  {
    path: '**',
    loadComponent: () => import('./core/shell/not-found/not-found.page').then(m => m.NotFoundPage),
  },
];

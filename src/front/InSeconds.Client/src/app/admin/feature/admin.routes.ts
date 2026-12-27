import { inject } from '@angular/core';
import { CanActivateFn, RedirectFunction, Router, Routes } from '@angular/router';
import { provideAdminApi } from '../data-access/admin-api.providers';
import { AdminShellPage } from './admin-shell/admin-shell.page';
import { DEFAULT_TAB, LEGACY_TAB_NAMES } from '../domain/admin-navigation';

/**
 * `/admin` n'a pas de contenu : il mène à l'onglet d'arrivée (l'accueil, `dashboard`). Les anciennes adresses
 * `/admin?tab=…` sont redirigées vers l'onglet demandé, le pool s'appelant `catalogue` et l'ancien onglet Actions
 * menant aux Morceaux, où le réglage du cooldown a été replié.
 */
const defaultTab: RedirectFunction = ({ queryParams }) => {
  const { tab, ...others } = queryParams;
  return inject(Router).createUrlTree(['/admin', legacyTabTarget(tab)], { queryParams: others });
};

/** L'onglet où mène un ancien `?tab=` : le catalogue pour `pool` et `actions`, l'onglet du même nom s'il existe, sinon l'onglet d'arrivée. */
function legacyTabTarget(tab: unknown): string {
  if (tab === 'pool' || tab === 'actions') return 'catalogue';
  if (tab === 'defis') return DEFAULT_TAB;
  if (tab === 'stats') return 'audience';
  if (typeof tab === 'string' && LEGACY_TAB_NAMES.has(tab)) return tab;
  return DEFAULT_TAB;
}

/** L'ancienne adresse `/admin/pool` mène au catalogue, page de la grille comprise. */
const poolToCatalogue: RedirectFunction = ({ queryParams, fragment }) =>
  inject(Router).createUrlTree(['/admin/catalogue'], { queryParams, fragment: fragment ?? undefined });

/** L'ancien onglet Défis n'existe plus : ses défis sont dans l'accueil (le calendrier de la date, le tableau du mois). Un `?mois=aaaa-mm` s'ouvre sur le dernier jour de l'accueil, sans jour précis. */
const challengesToDashboard: RedirectFunction = () => inject(Router).createUrlTree(['/admin', DEFAULT_TAB]);

/** L'ancien onglet Jeu est devenu la page Défi, `historique` (la liste des défis) ; la query string suit. */
const gameToHistory: RedirectFunction = ({ queryParams, fragment }) =>
  inject(Router).createUrlTree(['/admin/historique'], { queryParams, fragment: fragment ?? undefined });

/** L'ancien onglet Stats mène à Audience (qui vient, s'il revient). */
const statsToAudience: RedirectFunction = () => inject(Router).createUrlTree(['/admin/audience']);

/** L'ancien onglet Actions n'existe plus : son réglage (le cooldown) est en tête des Morceaux, ses témoins dans le panneau technique. */
const actionsToCatalogue: RedirectFunction = () => inject(Router).createUrlTree(['/admin/catalogue']);

/** L'ancienne feuille d'un joueur (`/admin/joueurs?joueur=<id>`) est devenue sa page. */
const playerParamToPage: CanActivateFn = ({ queryParamMap }) => {
  const id = queryParamMap.get('joueur');
  return id ? inject(Router).createUrlTree(['/admin/joueurs', id]) : true;
};

/** L'ancienne feuille d'un groupe (`/admin/groupes?groupe=<id>`) est devenue sa page. */
const groupParamToPage: CanActivateFn = ({ queryParamMap }) => {
  const id = queryParamMap.get('groupe');
  return id ? inject(Router).createUrlTree(['/admin/groupes', id]) : true;
};

/** L'ancienne fiche d'une playlist (`/admin/playlists?playlist=<id>&liste=<liste>`) est devenue sa page, la liste ouverte comprise. */
const playlistParamToPage: CanActivateFn = ({ queryParamMap }) => {
  const id = queryParamMap.get('playlist');
  return id ? inject(Router).createUrlTree(['/admin/playlists', id], { queryParams: { detail: queryParamMap.get('liste') ?? undefined } }) : true;
};

/** Un groupe et une playlist se désignent par un nombre : toute autre adresse ramène à leur liste. */
const numericId = (list: string): CanActivateFn => ({ paramMap }) => /^\d+$/.test(paramMap.get('id') ?? '') || inject(Router).createUrlTree([list]);

/** Un onglet inconnu (`/admin/nimporte`) mène à l'onglet d'arrivée. */
const unknownTab: RedirectFunction = () => inject(Router).createUrlTree(['/admin', DEFAULT_TAB]);

/** Routes du domaine `admin`, chargées à la demande (`/admin/...`) avec les clients de l'API. Chaque page fournit ses stores, sauf une liste (joueurs, groupes, playlists) et la page d'un de ses éléments, qui partagent celui de leur parent (`PlayersSectionPage`…). */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminShellPage,
    providers: [provideAdminApi()],
    children: [
      { path: '', pathMatch: 'full', redirectTo: defaultTab },
      { path: 'pool', pathMatch: 'full', redirectTo: poolToCatalogue },
      { path: 'dashboard', loadComponent: () => import('./dashboard/dashboard.page').then(m => m.DashboardPage) },
      { path: 'defis', pathMatch: 'full', redirectTo: challengesToDashboard },
      { path: 'catalogue', loadComponent: () => import('./pool/catalogue.page').then(m => m.CataloguePage) },
      { path: 'themes', loadComponent: () => import('./themes/themes.page').then(m => m.ThemesPage) },
      { path: 'a-valider', loadComponent: () => import('./candidates/candidates.page').then(m => m.CandidatesPage) },
      {
        path: 'playlists',
        loadComponent: () => import('./playlists/playlists-section.page').then(m => m.PlaylistsSectionPage),
        children: [
          { path: '', pathMatch: 'full', canActivate: [playlistParamToPage], loadComponent: () => import('./playlists/playlists.page').then(m => m.PlaylistsPage) },
          { path: ':id', canActivate: [numericId('/admin/playlists')], loadComponent: () => import('./playlist/playlist.page').then(m => m.PlaylistPage) },
        ],
      },
      { path: 'live', loadComponent: () => import('./live/live.page').then(m => m.LivePage) },
      { path: 'remplacements', loadComponent: () => import('./substitutions/substitutions.page').then(m => m.SubstitutionsPage) },
      { path: 'sources', loadComponent: () => import('./sources/sources.page').then(m => m.SourcesPage) },
      { path: 'systeme', loadComponent: () => import('./system/system.page').then(m => m.SystemPage) },
      { path: 'reglages', loadComponent: () => import('./settings/settings.page').then(m => m.SettingsPage) },
      { path: 'audience', loadComponent: () => import('./audience/audience.page').then(m => m.AudiencePage) },
      { path: 'historique', loadComponent: () => import('./historique/historique.page').then(m => m.HistoriquePage) },
      { path: 'jeu', pathMatch: 'full', redirectTo: gameToHistory },
      { path: 'stats', pathMatch: 'full', redirectTo: statsToAudience },
      {
        path: 'groupes',
        loadComponent: () => import('./groups/groups-section.page').then(m => m.GroupsSectionPage),
        children: [
          { path: '', pathMatch: 'full', canActivate: [groupParamToPage], loadComponent: () => import('./groups/groups.page').then(m => m.GroupsPage) },
          { path: ':id', canActivate: [numericId('/admin/groupes')], loadComponent: () => import('./group/group.page').then(m => m.GroupPage) },
        ],
      },
      {
        path: 'joueurs',
        loadComponent: () => import('./players/players-section.page').then(m => m.PlayersSectionPage),
        children: [
          { path: '', pathMatch: 'full', canActivate: [playerParamToPage], loadComponent: () => import('./players/players.page').then(m => m.PlayersPage) },
          { path: ':id', loadComponent: () => import('./player/player.page').then(m => m.PlayerPage) },
        ],
      },
      { path: 'actions', pathMatch: 'full', redirectTo: actionsToCatalogue },
      { path: '**', redirectTo: unknownTab },
    ],
  },
];

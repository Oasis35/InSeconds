import { InjectionToken, Provider } from '@angular/core';
import { ADMIN_API_BASE_URL, AdminClient } from '../../api/admin/api.generated';
import { CATALOGUE_API_BASE_URL, CatalogueClient } from '../../api/catalogue/api.generated';
import { DAILY_API_BASE_URL, DailyClient } from '../../api/daily/api.generated';
import { LIVE_API_BASE_URL, LiveClient } from '../../api/live/api.generated';
import { NOTIFICATIONS_API_BASE_URL, NotificationsClient } from '../../api/notifications/api.generated';
import { PLAYLISTS_API_BASE_URL, PlaylistsClient } from '../../api/playlists/api.generated';
import { SOCIAL_API_BASE_URL, SocialClient } from '../../api/social/api.generated';
import { environment } from '../../../environments/environment';
import { ForcedTracksApi } from './forced-tracks.api';
import { TodayRepairApi } from './today-repair.api';
import { HotSettingsApi } from './hot-settings.api';
import { CandidateCount } from './candidate-count';
import { SourcesAttention } from './sources-attention';
import { CatalogueApi } from './catalogue.api';
import { ChallengesApi } from './challenges.api';
import { DashboardApi } from './dashboard.api';
import { StatsApi } from './stats.api';
import { AdminGroupsApi } from './groups.api';
import { AdminLiveApi } from './live.api';
import { AdminPlaylistsApi } from './playlists.api';
import { AdminSubstitutionsApi } from './substitutions.api';
import { GithubCiApi } from './github-ci.api';
import { JobsApi } from './jobs.api';
import { AdminPlayersApi } from './players.api';
import { AdminSearchApi } from './admin-search.api';
import { AdminNotificationsApi } from './notifications.api';
import { NotificationRunsApi } from './notification-runs.api';
import { SystemApi } from './system.api';

/** Adresse du tableau de bord des tâches planifiées (Hangfire), servi par l'API et réservé aux admins (`/jobs`, S3). */
export const JOBS_DASHBOARD_URL = new InjectionToken<string>('JOBS_DASHBOARD_URL');

/** Le tableau « Exploitation » de Grafana Cloud (prod seulement : le staging n'envoie aucune télémétrie). Un lien, rien n'est lu chez Grafana. */
export const GRAFANA_DASHBOARD_URL = 'https://smartfennec1267.grafana.net/d/inseconds-exploitation';

/**
 * Les clients générés dont l'admin se sert (le suivi des tâches `api/admin`, le pool `api/catalogue`, les routes admin du jeu du jour `api/daily`
 * la modération des groupes `api/social`, l'écran Playlists `api/admin/playlists` et l'écran Live `api/admin/live`), leurs adresses et les adaptateurs de l'admin, fournis par les **routes** de l'admin, chargées à la demande,
 * et non au démarrage : un fournisseur du démarrage qui importe le jeton d'un client met tout ce client dans le bundle initial. Les clients sont
 * redonnés ici pour lire l'adresse de la route, absente de la racine. Vide en dev et en E2E : le proxy d'`ng serve` relaie `/api`.
 */
export function provideAdminApi(): Provider[] {
  return [
    { provide: ADMIN_API_BASE_URL, useValue: environment.apiUrl },
    { provide: CATALOGUE_API_BASE_URL, useValue: environment.apiUrl },
    { provide: DAILY_API_BASE_URL, useValue: environment.apiUrl },
    { provide: SOCIAL_API_BASE_URL, useValue: environment.apiUrl },
    { provide: NOTIFICATIONS_API_BASE_URL, useValue: environment.apiUrl },
    { provide: PLAYLISTS_API_BASE_URL, useValue: environment.apiUrl },
    { provide: LIVE_API_BASE_URL, useValue: environment.apiUrl },
    { provide: JOBS_DASHBOARD_URL, useValue: `${environment.apiUrl}/jobs` },
    AdminClient, CatalogueClient, DailyClient, SocialClient, PlaylistsClient, LiveClient, NotificationsClient,
    ForcedTracksApi, TodayRepairApi, HotSettingsApi, CatalogueApi, CandidateCount, SourcesAttention, ChallengesApi, DashboardApi, StatsApi, JobsApi, AdminPlayersApi, AdminGroupsApi, AdminPlaylistsApi, AdminLiveApi, AdminSubstitutionsApi, AdminSearchApi, AdminNotificationsApi, NotificationRunsApi, SystemApi, GithubCiApi,
  ];
}

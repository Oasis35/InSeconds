import { NOTIFICATIONS_PERMISSION } from '../domain/tester';
import { isPlatformBrowser } from '@angular/common';
import { EnvironmentProviders, Injector, PLATFORM_ID, effect, inject, makeEnvironmentProviders, provideAppInitializer, untracked } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';
import { SessionStore } from '../../core/session/session.store';
import { BELL_SETTINGS } from '../../core/shell/header-bell/bell-parts';
import { ArrivalSourceService } from '../data-access/arrival-source.service';
import { providePlayersApi } from '../data-access/players.providers';
import { SessionLoader } from '../data-access/session-loader';

/**
 * Ce que le domaine `account` branche dans l'app dès le démarrage : l'adresse de l'API des joueurs,
 * l'interrupteur des notifications de la cloche, la source d'arrivée (lue avant que le routeur ne change l'adresse) et la lecture de l'identité
 * (`GET /api/players/me`). La lecture n'est pas attendue : l'affichage
 * ne dépend pas d'elle, seules les routes réservées aux comptes l'attendent (`linkedAccountGuard`).
 */
export function provideAccount(): EnvironmentProviders {
  return makeEnvironmentProviders([
    providePlayersApi(),
    { provide: BELL_SETTINGS, useValue: { permission: NOTIFICATIONS_PERMISSION, load: () => import('./bell-notifications/account-bell-settings').then(m => m.AccountBellSettings) } },
    provideAppInitializer(() => {
      // Le prérendu (construction) n'a ni joueur, ni onglet, ni API : l'identité et la source d'arrivée sont l'affaire du navigateur.
      if (!isPlatformBrowser(inject(PLATFORM_ID))) return;
      inject(ArrivalSourceService).capture();
      void inject(SessionLoader).ensureLoaded();
      syncNotifications();
    }),
  ]);
}

/**
 * Pour un testeur seulement, à la connexion et au changement de langue : renvoie au serveur l'abonnement que ce navigateur a déjà. Chargé à la
 * demande, le code des notifications n'alourdit pas le démarrage des autres.
 */
function syncNotifications(): void {
  const session = inject(SessionStore);
  const injector = inject(Injector);
  effect(() => {
    if (!session.permissions().includes(NOTIFICATIONS_PERMISSION)) return;
    const language = injector.get(LanguageService).current();
    untracked(() => void import('../data-access/notification-sync').then(({ NotificationSync }) => injector.get(NotificationSync).sync(language)));
  });
}

import {
  ApplicationConfig, ErrorHandler, inject, isDevMode, provideAppInitializer, provideBrowserGlobalErrorListeners,
  provideZonelessChangeDetection,
} from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideServiceWorker } from '@angular/service-worker';
import { provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';

import { BundledTranslateLoader } from './core/i18n/bundled-translate.loader';
import { provideAccount } from './account/feature/provide-account';
import { provideAdminStatus } from './admin/feature/provide-admin-status';
import { provideContribution } from './contribution/feature/provide-contribution';
import { provideLive } from './live/feature/provide-live';
import { providePlaylists } from './playlists/feature/provide-playlists';
import { provideDailyStatus } from './daily/feature/provide-daily-status';
import { provideDailyBell } from './daily/feature/provide-daily-bell';
import { provideSocial } from './social/feature/provide-social';
import { routes } from './app.routes';
import { provideViewportReporting } from './core/diagnostics/viewport-reporter';
import { GlobalErrorHandler } from './core/error-handler/global-error-handler';
import { healthCheckInterceptor } from './core/health/health-check.interceptor';
import { credentialsInterceptor } from './core/http/credentials.interceptor';
import { httpErrorReportingInterceptor } from './core/http/http-error-reporting.interceptor';
import { LanguageService } from './core/i18n/language.service';
import { PageMetaService } from './core/seo/page-meta.service';
import { InstallPromptService } from './core/pwa/install-prompt.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: ErrorHandler, useClass: GlobalErrorHandler },
    provideViewportReporting(),
    provideZonelessChangeDetection(),
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(
      withFetch(),
      withInterceptors([credentialsInterceptor, httpErrorReportingInterceptor, healthCheckInterceptor]),
    ),
    provideTranslateService({
      loader: provideTranslateLoader(BundledTranslateLoader),
    }),
    provideAppInitializer(() => inject(LanguageService).init()),
    provideAppInitializer(() => inject(PageMetaService).init()),
    provideAppInitializer(() => inject(InstallPromptService).init()),
    provideAccount(),
    provideDailyStatus(),
    provideDailyBell(),
    provideSocial(),
    provideContribution(),
    providePlaylists(),
    provideLive(),
    provideAdminStatus(),
    // Désactivé en dev (`ng serve`) : un service worker y servirait d'anciens fichiers.
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};

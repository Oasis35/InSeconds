import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { TranslateLoader, TranslateService, provideTranslateLoader, provideTranslateService } from '@ngx-translate/core';
import { BundledTranslateLoader } from './bundled-translate.loader';
import { translationBundle } from './translation-bundle.resolver';

describe('BundledTranslateLoader', () => {
  function setup() {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideTranslateService({ loader: provideTranslateLoader(BundledTranslateLoader) })],
    });
    const http = TestBed.inject(HttpTestingController);
    const translate = TestBed.inject(TranslateService);
    const open = (bundle: 'admin' | 'privacy') => TestBed.runInInjectionContext(() => translationBundle(bundle)(null!, null!)) as Promise<void>;
    const serve = (url: string, body: object) => http.expectOne(url).flush(body);
    return { http, translate, open, serve, loader: TestBed.inject(TranslateLoader) };
  }

  it('au départ, ne lit que le fichier commun', () => {
    const { http, translate, serve } = setup();

    translate.use('fr');
    serve('i18n/fr.json', { common: { close: 'Fermer' } });

    expect(translate.instant('common.close')).toBe('Fermer');
    http.verify();
  });

  it('ouvrir un écran à part ajoute ses textes, sans perdre ceux de la même section', async () => {
    const { translate, open, serve } = setup();
    translate.use('fr');
    serve('i18n/fr.json', { privacy: { title: 'Confidentialité' } });

    const opened = open('privacy');
    serve('i18n/privacy/fr.json', { privacy: { legalLink: 'Mentions' } });
    await opened;

    expect(translate.instant('privacy.title')).toBe('Confidentialité');
    expect(translate.instant('privacy.legalLink')).toBe('Mentions');
  });

  it('écran ouvert pendant que le fichier commun arrive : ses textes ne sont pas écrasés', async () => {
    const { http, translate, open, serve } = setup();
    translate.use('fr');

    const opened = open('admin');
    http.expectNone('i18n/admin/fr.json');
    serve('i18n/fr.json', { common: { close: 'Fermer' } });
    serve('i18n/admin/fr.json', { admin: { title: 'Admin' } });
    await opened;

    expect(translate.instant('admin.title')).toBe('Admin');
  });

  it('une langue choisie après l\'ouverture de l\'écran le reçoit avec son fichier commun', async () => {
    const { translate, open, serve } = setup();
    translate.use('fr');
    serve('i18n/fr.json', {});
    const opened = open('admin');
    serve('i18n/admin/fr.json', { admin: { title: 'Administration' } });
    await opened;

    translate.use('en');
    serve('i18n/en.json', {});
    serve('i18n/admin/en.json', { admin: { title: 'Back office' } });

    expect(translate.instant('admin.title')).toBe('Back office');
  });

  it('une seconde ouverture pendant le chargement attend le même fichier', async () => {
    const { translate, open, serve } = setup();
    translate.use('fr');
    serve('i18n/fr.json', {});

    const first = open('admin');
    let done = false;
    const second = open('admin').then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    serve('i18n/admin/fr.json', { admin: { title: 'Administration' } });
    await Promise.all([first, second]);

    expect(translate.instant('admin.title')).toBe('Administration');
  });

  it('un échec pendant un changement de langue se rattrape à la prochaine ouverture', async () => {
    const { http, translate, open, serve } = setup();
    translate.use('fr');
    serve('i18n/fr.json', {});
    const opened = open('admin');
    serve('i18n/admin/fr.json', { admin: { title: 'Administration' } });
    await opened;

    translate.use('en');
    serve('i18n/en.json', {});
    http.expectOne('i18n/admin/en.json').flush('', { status: 500, statusText: 'Erreur' });

    const again = open('admin');
    await Promise.resolve();
    serve('i18n/admin/fr.json', { admin: { title: 'Administration' } });
    serve('i18n/admin/en.json', { admin: { title: 'Back office' } });
    await again;
    expect(translate.instant('admin.title')).toBe('Back office');
  });

  it('un fichier d\'écran illisible n\'empêche pas la page, et se redemande à la prochaine ouverture', async () => {
    const { http, translate, open, serve } = setup();
    translate.use('fr');
    serve('i18n/fr.json', {});

    const failed = open('admin');
    http.expectOne('i18n/admin/fr.json').flush('', { status: 500, statusText: 'Erreur' });
    await expect(failed).resolves.toBeUndefined();

    const again = open('admin');
    serve('i18n/admin/fr.json', { admin: { title: 'Administration' } });
    await again;
    expect(translate.instant('admin.title')).toBe('Administration');
  });
});

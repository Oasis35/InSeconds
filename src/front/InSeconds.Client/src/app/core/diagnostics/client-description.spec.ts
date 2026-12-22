import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LanguageService } from '../i18n/language.service';
import { ClientDescription, versionLabel } from './client-description';

describe('ClientDescription', () => {
  it('dit la langue de l\'interface et la taille de la fenêtre, jamais l\'en-tête du navigateur', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(LanguageService).use('en');

    const info = TestBed.inject(ClientDescription).describe();

    expect(info).toEqual({ appVersion: undefined, language: 'en', device: `${window.innerWidth}x${window.innerHeight}` });
    expect(JSON.stringify(info)).not.toContain(navigator.userAgent);
  });

  it('la version joint la date de construction et le début du commit', () => {
    expect(versionLabel('2026-12-20T08:00:00Z', '6545ef50aabbccdd')).toBe('2026-12-20T08:00:00Z (6545ef50a)');
    expect(versionLabel('2026-12-20T08:00:00Z', null)).toBe('2026-12-20T08:00:00Z');
    expect(versionLabel(null, '6545ef50aabbccdd')).toBeUndefined();
  });
});

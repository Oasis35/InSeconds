import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { formatFullNumber } from './format-full-number';
import { FullNumberPipe } from './full-number.pipe';

describe('formatFullNumber', () => {
  it('montre le nombre en entier avec le séparateur de la langue, jamais abrégé', () => {
    expect(formatFullNumber(1_873_402_551, 'en')).toBe('1,873,402,551');
    // Espace fine insécable en français : normalisée pour la comparaison.
    expect(formatFullNumber(1_873_402_551, 'fr').replace(/\s/g, ' ')).toBe('1 873 402 551');
    expect(formatFullNumber(847_220, 'en')).not.toMatch(/[kKM]/);
  });

  it('le séparateur français ne casse pas la ligne', () => {
    expect(formatFullNumber(12_438_912, 'fr')).toMatch(/\u202f|\u00a0/);
  });
});

describe('FullNumberPipe', () => {
  it('suit la langue active', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), FullNumberPipe] });
    const translate = TestBed.inject(TranslateService);
    const pipe = TestBed.inject(FullNumberPipe);
    translate.use('en');
    expect(pipe.transform(3_482_117)).toBe('3,482,117');
    translate.use('fr');
    expect(pipe.transform(3_482_117).replace(/\s/g, ' ')).toBe('3 482 117');
    expect(pipe.transform(null)).toBe('');
  });
});

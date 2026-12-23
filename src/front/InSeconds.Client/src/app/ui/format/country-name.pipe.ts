import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** Le nom d'un pays (code ISO à deux lettres) dans la langue donnée ; le code lui-même si le navigateur ne le connaît pas. */
export function countryName(code: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** `{{ 'SE' | appCountry }}` → « Suède » (français) ou « Sweden » (anglais). Impur pour suivre un changement de langue, comme le `TranslatePipe`. */
@Pipe({ name: 'appCountry', pure: false })
export class CountryNamePipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(code: string): string {
    return countryName(code, this.translate.getCurrentLang() ?? 'fr');
  }
}

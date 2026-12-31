import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { TranslateLoader, TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { BundledTranslateLoader, TranslationBundle } from './bundled-translate.loader';

/** Résolveur d'une route : la page ne s'affiche qu'une fois ses textes lus, sans clé brute à l'écran. */
export function translationBundle(bundle: TranslationBundle): ResolveFn<boolean> {
  return async () => {
    const translate = inject(TranslateService);
    const loader = inject(TranslateLoader);
    // Sans ce chargeur (un test qui pose ses textes à la main), rien à lire.
    if (!(loader instanceof BundledTranslateLoader)) return true;
    const loaded = await firstValueFrom(loader.addBundle(bundle));
    for (const { lang, translations } of loaded) translate.setTranslation(lang, translations, true);
    return true;
  };
}

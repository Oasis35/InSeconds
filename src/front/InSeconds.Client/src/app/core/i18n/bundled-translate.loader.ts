import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { TranslateLoader, TranslationObject } from '@ngx-translate/core';
import { Observable, catchError, finalize, forkJoin, map, of, shareReplay, switchMap } from 'rxjs';

/** Les textes qui ne se chargent qu'avec leur écran (`public/i18n/<nom>/<langue>.json`) ; les autres sont dans `public/i18n/<langue>.json`. */
export type TranslationBundle = 'admin' | 'privacy';

/** Les textes d'un écran dans une langue. */
export interface BundleTexts {
  readonly lang: string;
  readonly translations: TranslationObject;
}

/**
 * Charge les textes d'une langue : le fichier commun, plus ceux des écrans déjà ouverts. Un écran dont les textes sont à part les demande avant de
 * s'afficher (`translationBundle`, résolveur de sa route) : `addBundle` les lit dans toutes les langues déjà demandées, et toute langue chargée
 * ensuite les reçoit avec le fichier commun.
 */
@Injectable()
export class BundledTranslateLoader implements TranslateLoader {
  private readonly http = inject(HttpClient);
  private readonly bundles = new Set<TranslationBundle>();
  private readonly pending = new Map<TranslationBundle, Observable<BundleTexts[]>>();
  /** Le chargement de chaque langue demandée : les textes d'un écran ne se fusionnent qu'après lui, sinon il les écraserait. */
  private readonly languages = new Map<string, Observable<TranslationObject>>();

  getTranslation(lang: string): Observable<TranslationObject> {
    const files = [this.read(`i18n/${lang}.json`), ...[...this.bundles].map(bundle => this.readBundle(bundle, lang))];
    const load = forkJoin(files).pipe(map(parts => parts.reduce(mergeSections, {})), shareReplay({ bufferSize: 1, refCount: false }));
    this.languages.set(lang, load);
    return load;
  }

  /**
   * Ajoute les textes d'un écran et les rend pour chaque langue déjà chargée ou en cours, une fois son fichier commun arrivé. Une seconde demande
   * pendant le chargement attend le même. Un fichier illisible n'est pas retenu : il sera redemandé à la prochaine ouverture de l'écran.
   */
  addBundle(bundle: TranslationBundle): Observable<BundleTexts[]> {
    const pending = this.pending.get(bundle);
    if (pending) return pending;
    if (this.bundles.has(bundle)) return of([]);
    this.bundles.add(bundle);
    const loads = [...this.languages].map(([lang, common]) => common.pipe(
      catchError(() => of(null)),
      // Le fichier de l'écran n'est demandé qu'une fois le commun arrivé : la fusion suit toujours son enregistrement. Sans commun, rien
      // n'est posé (la langue passerait pour chargée) : son prochain chargement prendra les deux.
      switchMap(texts => (texts === null ? of(null) : this.readBundle(bundle, lang).pipe(map(translations => ({ lang, translations }))))),
    ));
    const all = loads.length ? forkJoin(loads) : of([]);
    const load = all.pipe(
      map(results => results.filter(result => result !== null)),
      finalize(() => this.pending.delete(bundle)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    this.pending.set(bundle, load);
    return load;
  }

  private read(url: string): Observable<TranslationObject> {
    return this.http.get<TranslationObject>(url);
  }

  private readBundle(bundle: TranslationBundle, lang: string): Observable<TranslationObject> {
    return this.read(`i18n/${bundle}/${lang}.json`).pipe(catchError(() => {
      this.bundles.delete(bundle);
      return of({});
    }));
  }
}

/** Fusionne par section de premier niveau : `privacy` a son titre dans le fichier commun et son texte à part. */
function mergeSections(all: TranslationObject, part: TranslationObject): TranslationObject {
  const merged: TranslationObject = { ...all };
  for (const [section, texts] of Object.entries(part)) {
    merged[section] = { ...(merged[section] as TranslationObject | undefined), ...(texts as TranslationObject) };
  }
  return merged;
}

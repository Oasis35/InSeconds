import { Params, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

/**
 * Le routeur, Retour et la route d'une page qui garde un élément ouvert dans son adresse (`?playlist=3`, voir `injectDetailParam`), avec un vrai historique : naviguer
 * empile une adresse (ou remplace la dernière avec `replaceUrl`), Retour en dépile, et `queryParamMap` suit. Un paramètre `null` est retiré de l'adresse.
 */
export function fakeDetailRouting(initial: Record<string, string> = {}) {
  const history: Record<string, string>[] = [initial];
  const params$ = new BehaviorSubject(convertToParamMap(initial));
  const publish = () => params$.next(convertToParamMap(history.at(-1)!));
  const goBack = (steps: number) => {
    history.length = Math.max(1, history.length - steps);
    publish();
  };
  const router = {
    navigate: vi.fn((_commands: unknown, extras: { queryParams?: Params; replaceUrl?: boolean } = {}) => {
      const merged = Object.entries({ ...history.at(-1), ...extras.queryParams }).filter(([, value]) => value !== null);
      if (extras.replaceUrl) history.pop();
      history.push(Object.fromEntries(merged) as Record<string, string>);
      publish();
      return Promise.resolve(true);
    }),
  };
  const location = { back: vi.fn(() => goBack(1)), historyGo: vi.fn((steps: number) => goBack(-steps)) };
  const route = { queryParamMap: params$, snapshot: { queryParamMap: convertToParamMap(initial) } };
  /** L'adresse du moment. */
  const query = () => history.at(-1)!;
  return { router, location, route, query };
}

import { convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';

/**
 * Le routeur, Retour et la route d'une page qui garde un élément ouvert dans son adresse (`?playlist=3`, voir `injectDetailParam`) : naviguer pose ou retire le
 * paramètre dans l'adresse de test, Retour le retire, et `queryParamMap` suit.
 */
export function fakeDetailRouting(param: string, initial: Record<string, string>) {
  const query = new Map(Object.entries(initial));
  const params$ = new BehaviorSubject(convertToParamMap(initial));
  const publish = () => params$.next(convertToParamMap(Object.fromEntries(query)));
  const router = {
    navigate: vi.fn((_commands: unknown, extras: { queryParams?: Record<string, unknown> }) => {
      const value = extras.queryParams?.[param];
      if (extras.queryParams && param in extras.queryParams) {
        if (value === null) query.delete(param); else query.set(param, `${value as string | number}`);
        publish();
      }
      return Promise.resolve(true);
    }),
  };
  const location = { back: vi.fn(() => { query.delete(param); publish(); }) };
  const route = { queryParamMap: params$, snapshot: { queryParamMap: convertToParamMap(initial) } };
  return { router, location, route, params$ };
}

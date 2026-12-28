import { Location } from '@angular/common';
import { Signal, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { map } from 'rxjs';

/** L'élément affiché dans la feuille de détail d'une page, tenu dans l'adresse (`?morceau=12`). */
export interface DetailParam {
  /** La valeur du paramètre, `null` quand la feuille est fermée. */
  readonly value: Signal<string | null>;
  /**
   * Ouvre la feuille sur un élément. Feuille fermée : l'adresse s'empile, pour que Retour la referme. Déjà ouverte (on passe d'un
   * élément à l'autre) : l'adresse est remplacée, Retour ferme alors la feuille d'un coup.
   */
  open(value: string): void;
  /**
   * Ferme la feuille (la croix). Ouverte depuis la page, c'est un Retour du navigateur, pour ne pas empiler une entrée de plus ;
   * arrivé par un lien, l'adresse est remplacée.
   */
  close(): void;
}

/**
 * Le paramètre d'adresse d'une feuille de détail : Retour du navigateur la ferme, la croix aussi, un lien la rouvre.
 * À appeler dans un contexte d'injection (le constructeur de la page).
 */
export function injectDetailParam(name: string): DetailParam {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const location = inject(Location);
  const value = toSignal(route.queryParamMap.pipe(map(params => params.get(name))), { initialValue: route.snapshot.queryParamMap.get(name) });
  let openedHere = false;

  const navigate = (next: string | null, replaceUrl: boolean): void => {
    void router.navigate([], { relativeTo: route, queryParams: { [name]: next }, queryParamsHandling: 'merge', replaceUrl });
  };

  return {
    value,
    open(next: string): void {
      const alreadyOpen = value() !== null;
      if (!alreadyOpen) openedHere = true;
      navigate(next, alreadyOpen);
    },
    close(): void {
      if (value() === null) return;
      if (openedHere) {
        openedHere = false;
        location.back();
      } else {
        navigate(null, true);
      }
    },
  };
}

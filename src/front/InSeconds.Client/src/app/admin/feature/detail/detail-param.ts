import { Location } from '@angular/common';
import { Signal, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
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

/** Une feuille dont les listes ont aussi leur adresse (`?playlist=3&liste=silent`) : Retour revient de la liste à la feuille, puis ferme la feuille. */
export interface NestedDetailParam extends DetailParam {
  /** La liste ouverte dans la feuille, `null` sans aucune. Ouvrir un autre élément ou fermer la feuille l'enlève de l'adresse. */
  readonly inner: Signal<string | null>;
  /** Ouvre une liste. `stacked` : elle prend la place de la feuille (téléphone), l'adresse s'empile ; sinon (un onglet, sur PC) l'adresse est remplacée et Retour ferme la feuille. */
  openInner(value: string, stacked: boolean): void;
  /** Revient à la feuille : un Retour du navigateur si la liste a été empilée, sinon l'adresse est remplacée. */
  closeInner(): void;
}

/**
 * Le paramètre d'adresse d'une feuille de détail : Retour du navigateur la ferme, la croix aussi, un lien la rouvre.
 * À appeler dans un contexte d'injection (le constructeur de la page).
 */
export function injectDetailParam(name: string): DetailParam {
  return injectParams(name, null);
}

/** Comme `injectDetailParam`, pour une feuille dont les listes ont leur propre paramètre (`innerName`). */
export function injectNestedDetailParam(name: string, innerName: string): NestedDetailParam {
  return injectParams(name, innerName);
}

function injectParams(name: string, innerName: string | null): NestedDetailParam {
  const route = inject(ActivatedRoute);
  const router = inject(Router);
  const location = inject(Location);
  const read = (key: string): Signal<string | null> =>
    toSignal(route.queryParamMap.pipe(map(params => params.get(key))), { initialValue: route.snapshot.queryParamMap.get(key) });
  const value = read(name);
  const inner = innerName === null ? signal(null).asReadonly() : read(innerName);
  let openedHere = false;
  let innerStacked = false;

  const navigate = (queryParams: Params, replaceUrl: boolean): void => {
    void router.navigate([], { relativeTo: route, queryParams, queryParamsHandling: 'merge', replaceUrl });
  };
  const sheet = (next: string | null): Params => (innerName === null ? { [name]: next } : { [name]: next, [innerName]: null });
  const list = (next: string | null): Params => (innerName === null ? {} : { [innerName]: next });

  return {
    value,
    inner,
    open(next: string): void {
      const alreadyOpen = value() !== null;
      if (!alreadyOpen) openedHere = true;
      navigate(sheet(next), alreadyOpen);
    },
    close(): void {
      if (value() === null) return;
      if (!openedHere) {
        navigate(sheet(null), true);
        return;
      }
      openedHere = false;
      // Une liste empilée par-dessus la feuille : la croix ferme les deux.
      if (inner() !== null && innerStacked) location.historyGo(-2);
      else location.back();
    },
    openInner(next: string, stacked: boolean): void {
      const alreadyOpen = inner() !== null;
      if (!alreadyOpen) innerStacked = stacked;
      navigate(list(next), alreadyOpen || !stacked);
    },
    closeInner(): void {
      if (inner() === null) return;
      if (innerStacked) location.back();
      else navigate(list(null), true);
    },
  };
}

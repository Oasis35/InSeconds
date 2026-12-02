import { Injectable, signal } from '@angular/core';
import { ActionBarEntry } from '../domain/action-bar';

/** Une action de la barre contextuelle : son libellé (clé de traduction, avec ses paramètres), son aspect et ce qu'elle lance. */
export interface ActionBarItem extends ActionBarEntry {
  readonly run: () => void;
}

/** Ce que la barre contextuelle montre : combien d'éléments sont choisis, les actions groupées et la sortie de la sélection. */
export interface ActionBarState {
  readonly count: number;
  readonly actions: readonly ActionBarItem[];
  readonly clear: () => void;
}

/**
 * La barre d'action contextuelle de l'admin : quand une page a une sélection, elle y pose les actions groupées et la coque les montre à
 * la place de la barre de segments (téléphone) ou collées en haut du contenu (PC). La page l'efface quand la sélection se vide ou
 * quand elle est détruite. À la racine : la coque survit aux pages, qui se détruisent à chaque changement de page.
 */
@Injectable({ providedIn: 'root' })
export class AdminActionBar {
  private readonly _state = signal<ActionBarState | null>(null);
  readonly state = this._state.asReadonly();

  set(state: ActionBarState): void {
    this._state.set(state);
  }

  clear(): void {
    this._state.set(null);
  }

  /** Lance l'action dont l'identifiant est donné ; une action grisée ne part pas. */
  run(id: string): void {
    const item = this._state()?.actions.find(a => a.id === id);
    if (item && !item.disabled) item.run();
  }
}

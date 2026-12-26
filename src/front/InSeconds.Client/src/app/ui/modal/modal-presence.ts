import { Injectable, signal } from '@angular/core';

/**
 * Une fenêtre est-elle ouverte ? Écrit par `ModalService`, lu sans lui : ce fichier n'importe pas le CDK, qui reste ainsi hors
 * du chargement initial (la détection de nouvelle version le lit dès le démarrage).
 */
@Injectable({ providedIn: 'root' })
export class ModalPresence {
  private readonly _open = signal(false);
  readonly open = this._open.asReadonly();

  set(open: boolean): void {
    this._open.set(open);
  }
}

import { Injectable, signal } from '@angular/core';

/**
 * Le nombre de morceaux à voter, partagé entre l'onglet « Contribuer » (qui le lit au serveur) et l'écran « À voter » (qui le tient à jour à chaque voix).
 * Un service léger à la racine : il ne tire aucun client d'API dans le bundle initial.
 */
@Injectable({ providedIn: 'root' })
export class VoteCountService {
  private readonly _toVote = signal(0);
  readonly toVote = this._toVote.asReadonly();

  set(count: number): void {
    this._toVote.set(Math.max(0, count));
  }
}

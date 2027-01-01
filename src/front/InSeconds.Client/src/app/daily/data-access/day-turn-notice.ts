import { Injectable, inject } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';

/** Clé du stockage local : le jour de jeu dont la date a déjà tourné sur la tuile de l'accueil. */
export const DAY_TURN_KEY = 'inseconds.homeDayTurned';

/** La date qui tourne sur la carte du défi, une fois par jour de jeu : le dernier jour déjà montré est gardé dans le navigateur. */
@Injectable({ providedIn: 'root' })
export class DayTurnNotice {
  private readonly storage = inject(StoragePort);

  /** Le joueur ouvre l'accueil pour la première fois de ce jour de jeu (`aaaa-mm-jj`). */
  due(today: string): boolean {
    return this.storage.get(DAY_TURN_KEY) !== today;
  }

  remember(today: string): void {
    this.storage.set(DAY_TURN_KEY, today);
  }
}

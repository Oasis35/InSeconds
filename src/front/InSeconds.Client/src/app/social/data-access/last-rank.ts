import { Injectable, inject } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';

const KEY = 'inseconds.groupRanks';
/** Plus que le maximum de groupes d'un joueur : les groupes quittés finissent par sortir de la liste. */
const KEPT = 10;

/**
 * La place du joueur dans chacun de ses groupes (« Cette semaine ») à sa dernière visite, gardée dans le navigateur pour montrer les places gagnées
 * depuis. Des numéros de groupe et des places seulement, jamais un nom ni un pseudo.
 */
@Injectable({ providedIn: 'root' })
export class LastRank {
  private readonly storage = inject(StoragePort);

  /** Les places gagnées depuis la dernière visite (0 à la première, ou s'il n'en a pas gagné) ; cette place devient la dernière vue. */
  takeGain(groupId: number, rank: number): number {
    const seen = this.read();
    const before = seen.find(([id]) => id === groupId)?.[1] ?? rank;
    if (before !== rank || seen[0]?.[0] !== groupId) {
      this.storage.set(KEY, JSON.stringify([[groupId, rank], ...seen.filter(([id]) => id !== groupId)].slice(0, KEPT)));
    }
    return Math.max(0, before - rank);
  }

  /** Plus de compte sur ce navigateur : le suivant ne part pas des places du précédent. */
  clear(): void {
    this.storage.remove(KEY);
  }

  private read(): readonly (readonly [number, number])[] {
    try {
      const value: unknown = JSON.parse(this.storage.get(KEY) ?? '[]');
      if (!Array.isArray(value)) return [];
      return value.filter((entry): entry is [number, number] => Array.isArray(entry) && entry.length === 2 && entry.every(part => Number.isInteger(part) && part > 0));
    } catch {
      return [];
    }
  }
}

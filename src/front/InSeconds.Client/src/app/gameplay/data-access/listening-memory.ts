import { Injectable, inject } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';

/** Clé du stockage local : les écoutes dues d'un mode, une par partie (celle du morceau en cours). Le mode en fait partie, les numéros de parties des modes pouvant être les mêmes. */
export const listeningKey = (mode: string): string => `inseconds.${mode}.pendingListening`;

/** Le nombre de parties gardées par mode : un défi jamais rouvert ne s'accumule pas sur l'appareil. */
const MAX_GAMES = 10;

/** Une écoute que le serveur n'a pas encore reçue : la partie, la position du morceau, la durée du palier. */
export interface PendingListening {
  readonly sessionId: number;
  readonly position: number;
  readonly seconds: number;
}

/**
 * L'écoute choisie, gardée sur l'appareil le temps que le serveur la reçoive (piège 35). Le plancher d'écoute vit côté serveur : une écoute faite
 * hors réseau s'oubliait au rechargement de la page, et la partie reprise repartait du premier palier. Rien de personnel ni qui identifie le
 * morceau : un numéro de partie, une position, une durée. Qui efface les données du site passe encore outre.
 */
@Injectable({ providedIn: 'root' })
export class ListeningMemory {
  private readonly storage = inject(StoragePort);

  /** La plus longue écoute de ce morceau que le serveur n'a pas reçue, 0 s'il n'y en a pas. */
  secondsOf(mode: string, sessionId: number, position: number): number {
    return this.read(mode).find(l => l.sessionId === sessionId && l.position === position)?.seconds ?? 0;
  }

  /** À appeler avant l'envoi : la page peut se fermer avant la réponse. Remplace l'écoute d'un autre morceau de la partie, jamais une plus longue du même. */
  remember(mode: string, listening: PendingListening): void {
    if (this.secondsOf(mode, listening.sessionId, listening.position) >= listening.seconds) return;
    this.write(mode, [...this.othersThan(mode, listening.sessionId), listening].slice(-MAX_GAMES));
  }

  /** Le serveur a reçu cette écoute : elle s'efface, sauf si une plus longue du même morceau, ou celle d'un autre, attend encore. */
  received(mode: string, listening: PendingListening): void {
    const pending = this.secondsOf(mode, listening.sessionId, listening.position);
    if (pending > 0 && pending <= listening.seconds) this.forgetGame(mode, listening.sessionId);
  }

  /** La partie est finie ou abandonnée : son écoute due ne sert plus. */
  forgetGame(mode: string, sessionId: number): void {
    this.write(mode, this.othersThan(mode, sessionId));
  }

  private othersThan(mode: string, sessionId: number): PendingListening[] {
    return this.read(mode).filter(l => l.sessionId !== sessionId);
  }

  private write(mode: string, listenings: readonly PendingListening[]): void {
    if (listenings.length === 0) this.storage.remove(listeningKey(mode));
    else this.storage.set(listeningKey(mode), JSON.stringify(listenings));
  }

  private read(mode: string): PendingListening[] {
    try {
      const parsed: unknown = JSON.parse(this.storage.get(listeningKey(mode)) ?? '[]');
      return Array.isArray(parsed) ? (parsed as (PendingListening | null)[]).filter(l => l !== null && typeof l.seconds === 'number') as PendingListening[] : [];
    } catch {
      // Valeur abîmée (écrite à la main) : comme si rien n'était retenu, la prochaine écoute la remplace.
      return [];
    }
  }
}

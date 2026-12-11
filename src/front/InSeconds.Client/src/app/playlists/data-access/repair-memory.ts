import { Injectable, inject } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';
import { RepairState } from '../domain/my-playlists';

/** Clés du stockage local : les playlists à réparer (code du défi → état) et l'interrupteur « Masquer celles à réparer ». */
export const REPAIR_KEY = 'inseconds.playlists.repair';
export const HIDE_ISSUES_KEY = 'inseconds.playlists.hideIssues';

/**
 * Ce que l'appareil sait des playlists qui ne se retirent plus : le serveur ne garde pas l'échec d'un tirage, alors le dernier refus (playlist
 * disparue ou source qui ne répond pas) est noté ici, par code de défi, et s'efface au premier tirage réussi. Rien de personnel : des codes de lien
 * et deux états. Hors des stores (le `localStorage` n'y vit pas).
 */
@Injectable({ providedIn: 'root' })
export class RepairMemory {
  private readonly storage = inject(StoragePort);

  read(): Record<string, RepairState> {
    try {
      const parsed: unknown = JSON.parse(this.storage.get(REPAIR_KEY) ?? '{}');
      if (typeof parsed !== 'object' || parsed === null) return {};
      return Object.fromEntries(Object.entries(parsed).filter(([, state]) => state === 'gone' || state === 'down')) as Record<string, RepairState>;
    } catch {
      return {};
    }
  }

  mark(code: string, state: RepairState): Record<string, RepairState> {
    return this.write({ ...this.read(), [code]: state });
  }

  clear(code: string): Record<string, RepairState> {
    const { [code]: _removed, ...rest } = this.read();
    return this.write(rest);
  }

  /** Garde seulement les codes encore listés : les défis purgés ne laissent pas de trace. */
  prune(codes: readonly string[]): Record<string, RepairState> {
    const kept = Object.fromEntries(Object.entries(this.read()).filter(([code]) => codes.includes(code)));
    return this.write(kept);
  }

  hideIssues(): boolean {
    return this.storage.get(HIDE_ISSUES_KEY) === '1';
  }

  setHideIssues(hide: boolean): void {
    if (hide) this.storage.set(HIDE_ISSUES_KEY, '1');
    else this.storage.remove(HIDE_ISSUES_KEY);
  }

  private write(repairs: Record<string, RepairState>): Record<string, RepairState> {
    if (Object.keys(repairs).length === 0) this.storage.remove(REPAIR_KEY);
    else this.storage.set(REPAIR_KEY, JSON.stringify(repairs));
    return repairs;
  }
}

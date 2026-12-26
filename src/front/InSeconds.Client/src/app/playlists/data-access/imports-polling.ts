import { Signal, effect, untracked } from '@angular/core';
import { PlaylistImport, isPending } from '../domain/imports';

/** Toutes les combien on relit « Tes playlists » tant qu'une préparation avance. */
export const IMPORTS_POLL_MS = 3000;

/**
 * Tant qu'une playlist se prépare, relit la liste toutes les 3 s : chaque relecture rend une nouvelle liste, qui arme la suivante. S'arrête seul quand plus rien n'avance, et avec le
 * composant (à appeler dans son constructeur). Une relecture en échec arrête la série : le battement de l'écran la relance.
 */
export function pollWhilePreparing(imports: Signal<readonly PlaylistImport[]>, reload: () => void, intervalMs = IMPORTS_POLL_MS): void {
  effect(onCleanup => {
    if (!imports().some(isPending)) return;
    const timer = setTimeout(() => untracked(reload), intervalMs);
    onCleanup(() => clearTimeout(timer));
  });
}

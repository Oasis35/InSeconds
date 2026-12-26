import { Signal, WritableSignal, computed, effect, untracked } from '@angular/core';
import { PlaylistImport, isPending } from '../domain/imports';

/** Toutes les combien on relit l'avancement tant qu'une préparation avance. */
export const IMPORTS_POLL_MS = 3000;

/**
 * Tant qu'une playlist se prépare et que l'onglet est visible, relit les préparations toutes les 3 s (la route légère, pas « Tes playlists »).
 * `finished` est appelé quand une préparation en cours a disparu : son défi est prêt, la liste est à relire. Une lecture en échec ne change rien et
 * la suivante retente. S'arrête seul quand plus rien n'avance, et avec le composant (à appeler dans son constructeur).
 */
export function pollWhilePreparing(
  imports: WritableSignal<readonly PlaylistImport[]>,
  read: () => Promise<readonly PlaylistImport[] | null>,
  finished: () => void,
  intervalMs = IMPORTS_POLL_MS,
): void {
  const pending: Signal<boolean> = computed(() => imports().some(isPending));
  effect(onCleanup => {
    if (!pending()) return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async (): Promise<void> => {
      const next = document.visibilityState === 'visible' ? await read() : null;
      if (stopped) return;
      if (next !== null) {
        const before = untracked(imports);
        imports.set(next);
        if (before.some(item => isPending(item) && !next.some(other => other.id === item.id))) finished();
      }
      if (untracked(pending)) timer = setTimeout(() => void tick(), intervalMs);
    };
    timer = setTimeout(() => void tick(), intervalMs);
    onCleanup(() => {
      stopped = true;
      clearTimeout(timer);
    });
  });
}

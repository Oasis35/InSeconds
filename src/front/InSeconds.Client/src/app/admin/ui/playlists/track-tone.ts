import { AdminPoolState } from '../../domain/admin-playlist';

/** La couleur de l'état d'un morceau : muet en rouge, remplacé en jaune, le reste en sourdine. */
export function trackTone(state: AdminPoolState): string {
  if (state === 'silent') return 'var(--color-fail)';
  return state === 'replaced' ? 'var(--color-warn)' : 'var(--text-muted)';
}

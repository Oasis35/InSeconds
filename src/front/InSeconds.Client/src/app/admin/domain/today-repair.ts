/** Pourquoi un morceau du défi du jour ne peut pas être remplacé : des joueurs l'ont joué, ou des parties sont en cours. */
export type ReplaceBlock = 'played' | 'in_progress';

/** Un morceau du défi du jour, vu de l'admin. */
export interface RepairTrack {
  readonly position: number;
  readonly artist: string;
  readonly title: string;
  /** `null` : il peut être remplacé. */
  readonly replaceBlocked: ReplaceBlock | null;
}

/** L'état du défi du jour et ce que l'admin peut y réparer (aucun historique : l'état du moment seulement). */
export interface TodayRepair {
  readonly date: string;
  readonly hasChallenge: boolean;
  readonly startedSessions: number;
  readonly pendingSessions: number;
  /** `true` : des parties ont commencé, le défi entier ne se refait plus. */
  readonly regenerateBlocked: boolean;
  readonly tracks: readonly RepairTrack[];
}

export type RepairAction = 'generate' | 'regenerate' | 'replace';

/** `ReplaceBlocked` du back en valeur du domaine ; une valeur inconnue (un back plus récent) bloque quand même, par prudence. */
export function toReplaceBlock(value: string | null | undefined): ReplaceBlock | null {
  if (value === null || value === undefined || value === '') return null;
  return value === 'in_progress' ? 'in_progress' : 'played';
}

/** « 3. Artiste - Titre » : le morceau tel que la confirmation le nomme. */
export function trackLabel(track: Pick<RepairTrack, 'position' | 'artist' | 'title'>): string {
  return `${track.position}. ${track.artist} - ${track.title}`;
}

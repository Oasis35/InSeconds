import { isDrawableTomorrow } from './pool-headcounts';
import { PoolTrack } from './pool-track';

/** Les morceaux que l'admin impose au défi de demain (le reste est tiré). */
export interface ForcedTracks {
  /** Demain (jour UTC), `yyyy-MM-dd`. */
  readonly date: string;
  /** Les morceaux d'un défi : le plafond des imposés. */
  readonly required: number;
  /** Le défi de demain est déjà tiré : plus rien ne s'impose. */
  readonly generated: boolean;
  readonly trackIds: readonly number[];
  /** Morceaux imposés pour aujourd'hui que la génération a remplacés par le tirage. */
  readonly replacedToday: number;
}

/** Pourquoi « Imposer pour demain » est grisé pour cette sélection. */
export type ForceBlock = 'notDrawable' | 'tooMany' | 'closed';

/** Les identifiants imposés une fois la sélection ajoutée à ceux d'avant (sans doublon). */
export function withSelection(forced: ForcedTracks, selected: readonly PoolTrack[]): readonly number[] {
  return [...new Set([...forced.trackIds, ...selected.map(t => t.id)])];
}

/**
 * Ce qui empêche d'imposer cette sélection pour demain, ou `null`. Même règle que l'API : demain n'est pas déjà tiré, chaque morceau est
 * tirable demain (jouable, hors cooldown), et le total des imposés ne dépasse pas un défi.
 */
export function forceBlockOf(selected: readonly PoolTrack[], forced: ForcedTracks | null, now: Date): ForceBlock | null {
  if (forced === null || selected.length === 0) return null;
  if (forced.generated) return 'closed';
  if (!selected.every(t => isDrawableTomorrow(t, now))) return 'notDrawable';
  return withSelection(forced, selected).length > forced.required ? 'tooMany' : null;
}

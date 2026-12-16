/**
 * Seuil d'alerte du cooldown, en jours : en dessous, un morceau revient trop vite, il faut ajouter des morceaux au pool.
 * Il ne bloque rien (#275), il colore le cooldown de l'onglet Morceaux et y affiche un avertissement.
 */
export const COOLDOWN_ALERT_DAYS = 14;
/** En dessous, le cooldown est critique (rouge). */
export const COOLDOWN_CRITICAL_DAYS = 7;

/** Le cooldown en vigueur : la part du pool réglée, et ce qu'elle donne aujourd'hui sur le pool jouable. */
export interface CooldownSettings {
  readonly poolPercent: number;
  readonly days: number;
  readonly playableCount: number;
}

/** La couleur du cooldown : critique (moins de 7 jours), sous le seuil d'alerte (moins de 14), ou suffisant. */
export type CooldownTone = 'low' | 'medium' | 'high';

export function cooldownTone(days: number): CooldownTone {
  if (days < COOLDOWN_CRITICAL_DAYS) return 'low';
  if (days < COOLDOWN_ALERT_DAYS) return 'medium';
  return 'high';
}

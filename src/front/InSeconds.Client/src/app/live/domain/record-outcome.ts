/** Un trajet terminé face au record de l'appareil : le premier posé, battu, égalé ou manqué, et de combien de points. */
export interface RecordOutcome {
  readonly kind: 'first' | 'beaten' | 'equal' | 'below';
  readonly gap: number;
}

/** `null` : zéro point sans record, il n'y a rien à dire. */
export function recordOutcome(total: number, record: number | null): RecordOutcome | null {
  if (record === null) return total > 0 ? { kind: 'first', gap: 0 } : null;
  if (total === record) return { kind: 'equal', gap: 0 };
  return total > record ? { kind: 'beaten', gap: total - record } : { kind: 'below', gap: record - total };
}

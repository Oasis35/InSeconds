import { InjectionToken, Type } from '@angular/core';

/**
 * Une entrée d'un autre domaine sur la page Historique (`/history/daily`) : un composant chargé à la demande, qui décide seul s'il s'affiche (la carte « Défis de groupe » des
 * playlists). Le Daily ne connaît pas les autres modes : chacun fournit la sienne, la page affiche ce qu'elle reçoit, rangé par `order`.
 */
export interface HistoryEntry {
  /** La place sous le calendrier, la plus petite d'abord. */
  readonly order: number;
  readonly load: () => Promise<Type<unknown>>;
}

/** Jeton multiple : un `{ provide: HISTORY_ENTRIES, multi: true, useValue }` par domaine ; aucun, aucune entrée. */
export const HISTORY_ENTRIES = new InjectionToken<readonly HistoryEntry[]>('HISTORY_ENTRIES', { factory: () => [] });

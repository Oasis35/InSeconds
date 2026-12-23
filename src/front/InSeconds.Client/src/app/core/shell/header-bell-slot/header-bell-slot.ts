import { InjectionToken, Type } from '@angular/core';

/**
 * La cloche de l'en-tête de l'accueil : un composant chargé à la demande, fourni par le domaine qui a des notifications (`providePlaylists()`), qui décide seul
 * s'il s'affiche. `core` ne connaît aucun domaine : sans fournisseur, rien.
 */
export interface HeaderBell {
  readonly load: () => Promise<Type<unknown>>;
}

export const HEADER_BELL = new InjectionToken<HeaderBell | null>('HEADER_BELL', { factory: () => null });

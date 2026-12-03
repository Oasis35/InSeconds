import { InjectionToken, Type } from '@angular/core';

/**
 * Le bouton « Contribuer » de l'en-tête, à côté d'« Admin » : un composant chargé à la demande, fourni par le domaine des contributeurs
 * (`provideContribution()`), qui décide seul s'il s'affiche (droit `catalogue.contribute`). `core` ne connaît aucun domaine : sans fournisseur, rien.
 */
export interface HeaderContribute {
  readonly load: () => Promise<Type<unknown>>;
}

export const HEADER_CONTRIBUTE = new InjectionToken<HeaderContribute | null>('HEADER_CONTRIBUTE', { factory: () => null });

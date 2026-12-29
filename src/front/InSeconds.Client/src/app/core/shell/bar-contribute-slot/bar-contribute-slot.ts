import { InjectionToken, Type } from '@angular/core';

/**
 * L'onglet « Contribuer » de la barre du bas, avant « Profil » : un composant chargé à la demande, fourni par le domaine des contributeurs
 * (`provideContribution()`), qui décide seul s'il s'affiche (droit `catalogue.contribute`). `core` ne connaît aucun domaine : sans fournisseur, rien.
 */
export interface BarContribute {
  readonly load: () => Promise<Type<unknown>>;
}

export const BAR_CONTRIBUTE = new InjectionToken<BarContribute | null>('BAR_CONTRIBUTE', { factory: () => null });

import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { SessionStore } from '../../core/session/session.store';
import { SessionLoader } from '../../account/data-access/session-loader';

/** Réserve `/contribuer` aux comptes qui ont le droit `catalogue.contribute` ; les autres retournent à l'accueil. Attend que l'identité soit lue. */
export const contributorGuard: CanActivateFn = async () => {
  // Les dépendances se résolvent avant le premier `await` : après lui, le contexte d'injection n'existe plus.
  const loader = inject(SessionLoader);
  const session = inject(SessionStore);
  const router = inject(Router);

  await loader.ensureLoaded();
  return session.has('catalogue.contribute') || router.createUrlTree(['/']);
};

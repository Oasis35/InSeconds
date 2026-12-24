import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { HealthService } from './health.service';

/** Réponses qui disent que l'API n'est pas joignable : réseau (0), passerelle (502 à 504) ou Cloudflare sans serveur (520 à 524). */
function mayBeDown(status: number): boolean {
  return status === 0 || (status >= 502 && status <= 504) || (status >= 520 && status <= 524);
}

/** Un appel à l'API qui échoue ainsi déclenche la sonde `/health` : c'est elle qui décide d'afficher « Service indisponible ». */
export const healthCheckInterceptor: HttpInterceptorFn = (req, next) => {
  const health = inject(HealthService);

  return next(req).pipe(
    tap({
      error: (error: unknown) => {
        if (error instanceof HttpErrorResponse && mayBeDown(error.status) && req.url.startsWith(`${environment.apiUrl}/api/`)) health.check();
      },
    }),
  );
};

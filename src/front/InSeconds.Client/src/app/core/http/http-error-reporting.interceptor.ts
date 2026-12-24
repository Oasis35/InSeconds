import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { readProblemDetails } from '../errors/app-error';
import { ErrorReportingService } from '../errors/error-reporting.service';
import { maskLinkCodes } from '../errors/link-path';

/**
 * Remonte les appels API en échec réseau (status 0) ou en erreur serveur (5xx), avec le code
 * d'erreur (traceId) du ProblemDetails quand il existe : front et back se retrouvent sur la même
 * trace. Les 4xx sont des réponses métier attendues : ignorées. `/health` se répète après un échec et
 * peut légitimement échouer pendant un redéploiement : ignoré aussi, comme un échec réseau survenu
 * pendant le départ de la page (requête coupée par un rechargement). L'erreur est re-propagée.
 */
export const httpErrorReportingInterceptor: HttpInterceptorFn = (req, next) => {
  const reporting = inject(ErrorReportingService);

  return next(req).pipe(
    catchError((error: unknown) => {
      const leftPage = error instanceof HttpErrorResponse && error.status === 0 && reporting.isLeavingPage();
      if (error instanceof HttpErrorResponse && shouldReport(req.url, error.status) && !leftPage) {
        void readProblemDetails(error.error).then(problem => {
          const traceId = typeof problem?.traceId === 'string' ? problem.traceId : null;
          if (traceId) reporting.setLastErrorCode(traceId);
          reporting.report({
            source: 'http',
            message: `${req.method} ${pathOf(req.url)} → ${error.status || 'échec réseau'}`,
            url: maskLinkCodes(req.url),
            httpStatus: error.status,
            relatedTraceId: traceId,
          });
        });
      }
      return throwError(() => error);
    }),
  );
};

function shouldReport(url: string, status: number): boolean {
  if (!url.includes('/api') || url.includes('/health')) return false;
  return status === 0 || status >= 500;
}

function pathOf(url: string): string {
  try {
    // Base factice pour résoudre une URL relative ; seul le chemin est gardé.
    return maskLinkCodes(new URL(url, 'https://inseconds.invalid').pathname);
  } catch {
    return maskLinkCodes(url);
  }
}

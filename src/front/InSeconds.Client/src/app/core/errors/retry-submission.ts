import { MonoTypeOperatorFunction, retry, throwError, timer } from 'rxjs';

const RETRIES = 2;
const DELAY_MS = 1000;

/** Renvoie deux fois, à une seconde d'écart, une réponse que le réseau (statut 0) ou le serveur (5xx) ont fait échouer (piège 32) ; un refus applicatif (4xx) remonte tout de suite. */
export function retrySubmission<T>(): MonoTypeOperatorFunction<T> {
  return retry({ count: RETRIES, delay: error => (isRetryable(error) ? timer(DELAY_MS) : throwError(() => error)) });
}

function isRetryable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status >= 500);
}

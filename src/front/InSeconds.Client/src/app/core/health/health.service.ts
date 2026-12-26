import { HttpClient } from '@angular/common/http';
import { DOCUMENT, DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  EMPTY, Subject, catchError, defer, distinctUntilChanged, exhaustMap, fromEvent, map, of, startWith, switchMap, takeWhile, tap,
  timeout, timer,
} from 'rxjs';
import { environment } from '../../../environments/environment';

export type HealthState = 'loading' | 'ok' | 'ko';

/** Intervalle entre deux sondes tant que l'API ne répond pas : court pour que l'overlay disparaisse vite après un redéploiement. */
export const HEALTH_POLL_MS = 5000;

/** Une sonde sans réponse après ce délai compte comme un échec. */
export const HEALTH_TIMEOUT_MS = 10_000;

/** Échecs consécutifs avant de déclarer l'API KO : un hoquet réseau ne masque pas l'app. */
export const HEALTH_KO_THRESHOLD = 3;

/**
 * Sonde `GET /health` et pilote l'overlay « Service indisponible ». Aucune boucle tant que tout va bien : une sonde au
 * démarrage, puis seulement à la demande (`check()`, appelé quand un appel à l'API échoue). Après un échec, la sonde se répète,
 * onglet visible seulement, jusqu'à la première réponse. L'overlay ne s'affiche qu'à l'état confirmé `ko`, jamais pendant le
 * `loading` initial.
 */
@Injectable({ providedIn: 'root' })
export class HealthService {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly document = inject(DOCUMENT);

  private readonly _state = signal<HealthState>('loading');
  readonly state = this._state.asReadonly();
  readonly isDown = computed(() => this._state() === 'ko');
  private readonly _latencyMs = signal<number | null>(null);
  /** Durée de la dernière sonde réussie, en millisecondes (affichée dans le panneau technique de l'admin) ; `null` avant la première. */
  readonly latencyMs = this._latencyMs.asReadonly();

  private readonly checks = new Subject<void>();
  private consecutiveFailures = 0;
  /** Une demande est arrivée depuis le départ de la dernière sonde : sa réponse peut dater d'avant la panne. */
  private recheck = false;
  private started = false;

  start(): void {
    if (this.started) return;
    this.started = true;

    const probe = defer(() => {
      this.recheck = false;
      const startedAt = performance.now();
      return this.http.get(`${environment.apiUrl}/health`).pipe(
        timeout(HEALTH_TIMEOUT_MS),
        map(() => {
          this._latencyMs.set(Math.round(performance.now() - startedAt));
          return true;
        }),
        catchError(() => of(false)),
      );
    });
    const visible = fromEvent(this.document, 'visibilitychange').pipe(
      startWith(null),
      map(() => this.document.visibilityState !== 'hidden'),
      distinctUntilChanged(),
    );

    this.checks
      .pipe(
        // Une série de sondes à la fois : une demande pendant qu'elle tourne la prolonge d'au moins une sonde.
        exhaustMap(() =>
          visible.pipe(
            switchMap(shown => (shown ? timer(0, HEALTH_POLL_MS).pipe(exhaustMap(() => probe)) : EMPTY)),
            tap(ok => this.record(ok)),
            takeWhile(ok => !ok || this.recheck, true),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe();
    this.check();
  }

  /** Demande à vérifier que l'API répond. Sans effet avant `start()` (tests E2E qui coupent la sonde). */
  check(): void {
    this.recheck = true;
    this.checks.next();
  }

  private record(ok: boolean): void {
    if (ok) {
      this.consecutiveFailures = 0;
      this._state.set('ok');
      return;
    }
    this.consecutiveFailures++;
    if (this.consecutiveFailures >= HEALTH_KO_THRESHOLD) this._state.set('ko');
  }
}

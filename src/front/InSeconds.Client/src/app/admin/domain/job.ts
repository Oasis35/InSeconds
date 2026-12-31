/** État du dernier passage d'une tâche, tel que `GET /api/admin/jobs/last-runs` le rend. */
export type JobState = 'queued' | 'processing' | 'succeeded' | 'failed' | 'retry_scheduled' | 'deleted';

/**
 * Le dernier passage d'une tâche planifiée, affiché dans le panneau technique de l'admin (« Tâches de la nuit »). Les instants sont des textes ISO.
 * `state` vide : jamais lancée, ou dernier passage de plus de 7 jours (Hangfire n'en garde pas plus).
 * `result` : le compte rendu si elle a réussi (`{ created, … }`, `{ checked, updated, failed }`) ;
 * `errorCode` : le code d'erreur si elle a échoué (`admin.pool_insufficient`), jamais un message.
 */
export interface JobLastRun {
  readonly id: string;
  readonly state: JobState | null;
  readonly at: string | null;
  readonly result: Readonly<Record<string, unknown>> | null;
  readonly errorCode: string | null;
  readonly retryAt: string | null;
  readonly nextRunAt: string | null;
}

/**
 * La couleur d'une tâche : réussie, à surveiller (pool insuffisant, extraits que Deezer n'a pas rendus, envois ratés), en échec, en cours,
 * jamais lancée, en retard (attendue dans cet environnement, pas relancée dans sa fenêtre) ou désactivée.
 */
export type JobTone = 'ok' | 'warn' | 'error' | 'running' | 'none' | 'late' | 'off';

const STATES: readonly JobState[] = ['queued', 'processing', 'succeeded', 'failed', 'retry_scheduled', 'deleted'];

/** Pas d'état : rien à montrer. Un état inconnu de l'API (une version plus récente) est traité comme « en cours ». */
export function toJobState(value: string | null | undefined): JobState | null {
  if (value === undefined || value === null) return null;
  return STATES.find(state => state === value) ?? 'processing';
}

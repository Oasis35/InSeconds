import { JobLastRun, JobTone } from './job';
import { LocalizedText, NotificationHistory, runTone } from './notification-runs';

/**
 * L'état technique que l'admin affiche dans son panneau (barre de gauche sur PC, menu repliable sur téléphone) : le déploiement
 * (commit du front, de l'API, et dernier commit de la branche déployée lu chez GitHub), la santé (API, dernière sauvegarde), les
 * tâches de la nuit et l'intégration continue. Rien ici ne lit le réseau : les adaptateurs donnent les valeurs, ces fonctions les jugent.
 */

/** Ce que l'API dit d'elle-même (`GET /api/admin/system`). */
export interface SystemInfo {
  /** Commit de l'API déployée ; `null` hors d'une image de prod ou de staging. */
  readonly commit: string | null;
  /** Fin de la dernière sauvegarde réussie (texte ISO) ; `null` au staging ou sans sauvegarde. */
  readonly lastBackupAt: string | null;
  readonly lastBackupOffSite: boolean | null;
  /** Le dernier passage de la sauvegarde, s'il a échoué ; `null` s'il a réussi. */
  readonly backupFailure: BackupFailure | null;
  /** Fin du dernier contrôle de restauration réussi (`backup-verify.sh`, texte ISO) ; `null` au staging ou s'il n'y en a jamais eu. */
  readonly lastRestoreTestAt: string | null;
  /** Le dernier contrôle de restauration, s'il a échoué ; `null` s'il a réussi. */
  readonly restoreTestFailure: BackupFailure | null;
}

/** Un passage en échec des scripts de sauvegarde : quand (texte ISO), à quelle étape, et le message court (détail dans Grafana). */
export interface BackupFailure {
  readonly at: string;
  readonly step: string | null;
  readonly message: string | null;
}

/** Le dernier passage de l'intégration continue sur une branche (lu chez GitHub). */
export interface CiRun {
  readonly branch: string;
  /** Le commit testé : le dernier poussé sur la branche, la CI tournant à chaque push. */
  readonly headSha: string;
  readonly state: CiState;
  /** La page du passage chez GitHub. */
  readonly url: string;
}

export type CiState = 'success' | 'failure' | 'running' | 'unknown';

/** Le dernier passage fini de la veille des services externes (`veille.yml`, lu chez GitHub). */
export interface WatchRun {
  readonly at: string;
  readonly state: CiState;
  readonly url: string;
}

/** Les deux branches déployées, dans l'ordre d'affichage : la prod (`main`) puis le staging. */
export const CI_BRANCHES = ['main', 'env/staging'] as const;
export type DeployedBranch = (typeof CI_BRANCHES)[number];

/** La branche que cet environnement déploie : `main` en prod, `env/staging` au staging, aucune en local et en E2E. */
export function deployedBranch(environmentName: string): DeployedBranch | null {
  if (environmentName === 'production') return 'main';
  if (environmentName === 'staging') return 'env/staging';
  return null;
}

/** L'état d'un passage d'après les champs `status` et `conclusion` de GitHub. Annulé ou sauté : on ne sait pas. */
export function toCiState(status: string | null | undefined, conclusion: string | null | undefined): CiState {
  if (status !== 'completed') return status ? 'running' : 'unknown';
  if (conclusion === 'success') return 'success';
  if (conclusion === 'failure' || conclusion === 'timed_out' || conclusion === 'startup_failure') return 'failure';
  return 'unknown';
}

/** Les sept premiers caractères d'un commit, comme GitHub les affiche. */
export function shortCommit(sha: string | null): string | null {
  return sha ? sha.slice(0, 7) : null;
}

/** Deux empreintes désignent le même commit (l'une peut être abrégée). */
export function sameCommit(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x.startsWith(y) || y.startsWith(x);
}

/**
 * Le verdict du déploiement :
 * - `aligned` : front, API et dernier commit de la branche sont le même commit ;
 * - `same` : front et API identiques, la branche n'a pas pu être lue chez GitHub ;
 * - `deploying` : en retard sur la branche, dont la CI tourne encore (le déploiement suivra) : pas une alerte ;
 * - `pending` : front et API identiques mais en retard sur la branche, CI finie (déploiement en échec ou bloqué) ;
 * - `mismatch` : front et API ne viennent pas du même commit ;
 * - `unknown` : un des deux commits manque (build local, `ng serve`, E2E).
 */
export type DeploymentVerdict = 'aligned' | 'same' | 'deploying' | 'pending' | 'mismatch' | 'unknown';

export function deploymentVerdict(
  front: string | null, api: string | null, branchHead: string | null, branchCiRunning = false,
): DeploymentVerdict {
  if (!front || !api) return 'unknown';
  if (!sameCommit(front, api)) return 'mismatch';
  if (!branchHead) return 'same';
  if (sameCommit(front, branchHead)) return 'aligned';
  return branchCiRunning ? 'deploying' : 'pending';
}

/**
 * Les tâches de la nuit, dans l'ordre de la nuit (UTC) : contrôle des extraits (23 h), défi du jour, clôture, les purges (index des
 * suggestions, joueurs, playlists, Live), puis les clips YouTube (8 h 15).
 */
export const NIGHTLY_JOBS = [
  'catalogue-refresh', 'daily-generate-challenge', 'daily-close-day', 'catalogue-purge-suggestion-index', 'players-purge-expired-tokens',
  'playlists-purge-challenges', 'live-purge-answers', 'catalogue-youtube-clips',
] as const;

/** Code d'erreur de la génération quand le pool n'a pas assez de morceaux avec extrait (elle réessaie toutes les 10 minutes). */
export const POOL_INSUFFICIENT_CODE = 'admin.pool_insufficient';

/**
 * Fenêtre d'une tâche de la nuit, en heures : elles tournent toutes une fois par jour, donc sans passage depuis plus de 26 heures (la
 * même marge que la sauvegarde), la nuit dernière n'a pas eu lieu. Hangfire ne garde pas plus de 7 jours : une tâche attendue et sans
 * aucun passage connu est aussi en retard.
 */
export const NIGHTLY_JOB_MAX_AGE_HOURS = 26;

export function jobTone(run: JobLastRun | undefined): JobTone {
  if (run?.state == null || run.state === 'deleted' || run.at === null) return 'none';
  if (run.state === 'queued' || run.state === 'processing') return 'running';
  if (run.state === 'failed' || run.state === 'retry_scheduled') return run.errorCode === POOL_INSUFFICIENT_CODE ? 'warn' : 'error';
  if (youtubeSwitchedOff(run.result)) return 'off';
  const failed = run.result?.['failed'];
  return (typeof failed === 'number' && failed > 0) || diversityRelaxed(run.result) ? 'warn' : 'ok';
}

/**
 * Le défi du jour a dû lâcher une règle de diversité (un seul morceau par artiste, par genre, par décennie) : `daily-generate-challenge`
 * rend `relaxation` > 0 dans son compte rendu (1 genre, 2 genre et décennie, 3 aucune règle). La ligne reste jusqu'à la nuit suivante.
 */
export function diversityRelaxed(result: JobLastRun['result']): boolean {
  const relaxation = result?.['relaxation'];
  return typeof relaxation === 'number' && relaxation > 0;
}

/** `catalogue-youtube-clips` passe sans rien faire quand les interrupteurs YouTube sont fermés : ses deux étapes rendent `enabled: 0`. */
function youtubeSwitchedOff(result: JobLastRun['result']): boolean {
  const enabled = (step: unknown) => (step as { enabled?: unknown } | null | undefined)?.enabled;
  return enabled(result?.['find']) === 0 && enabled(result?.['check']) === 0;
}

/** Une tâche de la nuit, telle que le panneau l'affiche : son nom (clé i18n `admin.system.jobs.<id>`), sa couleur, l'instant du passage. */
export interface NightlyJob {
  readonly id: string;
  readonly tone: JobTone;
  readonly at: string | null;
  /** Le tirage du défi a lâché une règle de diversité : l'alerte le dit à la place du « à surveiller » générique. */
  readonly diversityRelaxed?: boolean;
}

/**
 * Les tâches de la nuit dans l'ordre. `expected` : celles que cet environnement planifie ; une tâche attendue qui n'a pas réussi dans sa
 * fenêtre (`NIGHTLY_JOB_MAX_AGE_HOURS`) ou n'a aucun passage connu passe en `late`. Sans `now`, aucune n'est jugée en retard.
 */
export function nightlyJobs(runs: readonly JobLastRun[], now: Date | null = null, expected: readonly string[] = []): NightlyJob[] {
  return NIGHTLY_JOBS.map(id => {
    const run = runs.find(r => r.id === id);
    let tone = jobTone(run);
    if (now && expected.includes(id) && isLate(tone, run?.at ?? null, now)) tone = 'late';
    return { id, tone, at: run?.at ?? null, ...(diversityRelaxed(run?.result ?? null) ? { diversityRelaxed: true } : {}) };
  });
}

function isLate(tone: JobTone, at: string | null, now: Date): boolean {
  if (tone === 'none') return true;
  if (tone !== 'ok' || !at) return false;
  return (now.getTime() - new Date(at).getTime()) / 3_600_000 > NIGHTLY_JOB_MAX_AGE_HOURS;
}

/** `catalogue-refresh` et `catalogue-youtube-clips` ne tournent jamais au staging (même IP, mêmes quotas : piège 16) ; rien n'est attendu en local ni en E2E. */
export function expectedNightlyJobs(branch: DeployedBranch | null): readonly string[] {
  if (branch === 'main') return NIGHTLY_JOBS;
  if (branch === 'env/staging') return NIGHTLY_JOBS.filter(id => id !== 'catalogue-refresh' && id !== 'catalogue-youtube-clips');
  return [];
}

/** La sauvegarde et son contrôle de restauration n'existent qu'en prod : ailleurs, « aucun passage » est la normale. */
export function backupExpected(branch: DeployedBranch | null): boolean {
  return branch === 'main';
}

/**
 * La sauvegarde part chaque nuit à 3 h UTC, son contrôle de restauration à 4 h : plus de 26 heures sans réussite, une nuit a été
 * manquée (ou a échoué).
 */
export const BACKUP_MAX_AGE_HOURS = 26;

/**
 * `none` : aucun passage réussi connu (le staging n'en fait pas) ; `failed` : le dernier passage a échoué ; `stale` : la dernière réussite
 * date d'avant la nuit dernière. Vaut pour la sauvegarde comme pour son contrôle de restauration.
 */
export type BackupTone = 'ok' | 'stale' | 'failed' | 'none';

export function backupTone(lastSuccessAt: string | null, now: Date, failure: BackupFailure | null = null): BackupTone {
  if (failure) return 'failed';
  if (!lastSuccessAt) return 'none';
  const ageHours = (now.getTime() - new Date(lastSuccessAt).getTime()) / 3_600_000;
  return ageHours > BACKUP_MAX_AGE_HOURS ? 'stale' : 'ok';
}

/**
 * Une sauvegarde ou un contrôle à signaler : en échec, en retard, ou (là où elle est attendue, `expected`) jamais réussie : l'absence de
 * sauvegarde est la pire des alertes, elle ne doit pas passer pour « rien à signaler ».
 */
export function backupAlert(tone: BackupTone, expected = false): boolean {
  return tone === 'stale' || tone === 'failed' || (expected && tone === 'none');
}

/** Le pool vu du panneau technique : morceaux actifs sans extrait, et avec un extrait mais sans forme d'onde. */
export interface CatalogueHealth {
  readonly missingPreviewCount: number;
  readonly missingWaveformCount: number;
  /** YouTube a répondu « quota épuisé » : l'instant où la recherche des clips reprend (la porte vit en mémoire de l'API). Absent : quota ouvert. */
  readonly youtubeQuotaResumesAt?: string | null;
  /** Candidats lus qui attendent leur clip ; absent quand la fonction YouTube est fermée. */
  readonly youtubePendingCount?: number | null;
  /** Le dernier passage de suggestion depuis le démarrage de l'API ; absent s'il n'y en a pas eu. */
  readonly lastSuggestion?: LastSuggestion | null;
  /** La dernière lecture de Spotify ratée depuis le démarrage de l'API ; absent s'il n'y en a pas eu. */
  readonly lastSpotifyFailure?: SourceFailure | null;
  /** La même chose pour Apple Music. */
  readonly lastAppleMusicFailure?: SourceFailure | null;
}

/** Une lecture ratée de la page d'une playlist (Spotify, Apple Music) : quand, et pourquoi. */
export interface SourceFailure {
  readonly at: string;
  readonly reason: SourceFailureReason;
}

/** La veille passe chaque semaine : sans passage depuis plus de 8 jours, son planning s'est arrêté (GitHub le coupe après 60 jours sans activité). */
export const WATCH_MAX_AGE_DAYS = 8;

export function watchStale(watch: WatchRun | null, now: Date): boolean {
  return watch !== null && now.getTime() - new Date(watch.at).getTime() > WATCH_MAX_AGE_DAYS * 86_400_000;
}

export const SOURCE_FAILURE_REASONS = ['http', 'network', 'timeout', 'unreadable'] as const;
export type SourceFailureReason = (typeof SOURCE_FAILURE_REASONS)[number];

/** Le dernier passage de suggestion (« Lancer maintenant » de Sources) : quand, candidats déposés sur morceaux vus, sas plein ou non. */
export interface LastSuggestion {
  readonly at: string;
  readonly added: number;
  readonly seen: number;
  readonly sasFull: boolean;
}

/** Ce que le tirage du défi de demain trouverait maintenant (`GET /api/admin/daily/next-challenge`). */
export interface NextChallenge {
  /** Demain, `aaaa-mm-jj`. */
  readonly date: string;
  /** Morceaux jouables hors cooldown pour demain. */
  readonly eligibleCount: number;
  /** Morceaux qu'un défi demande. */
  readonly requiredCount: number;
  readonly generated: boolean;
}

/**
 * La ligne « Défi de demain » : `ready` (assez de morceaux hors cooldown, ou déjà tiré), `insufficient` (pas assez : la génération de
 * minuit échouera), `retrying` (la génération du jour a échoué et réessaie : `retryAt` donne l'heure du prochain essai).
 */
export type NextChallengeState =
  | { readonly kind: 'ready'; readonly eligibleCount: number; readonly generated: boolean }
  | { readonly kind: 'insufficient'; readonly eligibleCount: number; readonly requiredCount: number }
  | { readonly kind: 'retrying'; readonly retryAt: string | null };

export const GENERATE_CHALLENGE_JOB = 'daily-generate-challenge';

export function nextChallengeState(next: NextChallenge, runs: readonly JobLastRun[] | null): NextChallengeState {
  const generation = runs?.find(run => run.id === GENERATE_CHALLENGE_JOB);
  if (generation?.state === 'failed' || generation?.state === 'retry_scheduled') return { kind: 'retrying', retryAt: generation.retryAt };
  if (!next.generated && next.eligibleCount < next.requiredCount) {
    return { kind: 'insufficient', eligibleCount: next.eligibleCount, requiredCount: next.requiredCount };
  }
  return { kind: 'ready', eligibleCount: next.eligibleCount, generated: next.generated };
}

/** Ce qui compte comme une alerte dans le bouton d'état du téléphone. */
export interface AlertInputs {
  readonly verdict: DeploymentVerdict;
  readonly apiDown: boolean;
  readonly backup: BackupTone;
  /** Le contrôle de restauration de la sauvegarde. */
  readonly restoreTest: BackupTone;
  /** Une sauvegarde est attendue dans cet environnement (la prod, état de l'API lu) : sans réussite connue, c'est une alerte. */
  readonly backupExpected?: boolean;
  readonly jobs: readonly NightlyJob[];
  readonly ci: readonly (CiRun | null)[];
  /** La veille des services externes ; absente tant qu'elle n'est pas lue (ou sans passage). */
  readonly watch?: WatchRun | null;
  readonly watchStale?: boolean;
  /** Le défi de demain, s'il est lu ; un échec de la génération compte déjà par sa tâche. */
  readonly nextChallenge?: NextChallengeState | null;
  /** Les passages de l'envoi des notifications ; absents tant qu'ils ne sont pas lus, ou là où rien n'est attendu (local, E2E). */
  readonly notifications?: NotificationHistory | null;
}

/** Une alerte : sa clé (`admin.system.alert.<key>`) et son sujet quand il y en a un : la tâche ou la branche, ou un nom donné par l'API (`name`). */
export interface SystemAlert {
  readonly key: string;
  readonly subject?: string;
  readonly name?: LocalizedText;
}

const JOB_ALERT_KEY: Partial<Record<JobTone, string>> = { error: 'jobError', warn: 'jobWarn', late: 'jobLate' };

/** Une alerte par passage manqué, ou dont la dernière exécution a échoué ; le relancer avec succès la lève. */
export function notificationAlerts({ passes, runs }: NotificationHistory): SystemAlert[] {
  return passes.flatMap(pass => {
    if (pass.missedAt) return [{ key: 'notificationsMissed', name: pass.name }];
    const last = runs.find(run => run.pass === pass.key);
    return last && runTone(last) === 'error' ? [{ key: 'notificationsFailed', name: pass.name }] : [];
  });
}

function backupAlertOf(prefix: 'backup' | 'restore', tone: BackupTone, expected: boolean): SystemAlert[] {
  if (tone === 'failed') return [{ key: `${prefix}Failed` }];
  if (tone === 'stale') return [{ key: `${prefix}Stale` }];
  return expected && tone === 'none' ? [{ key: `${prefix}Never` }] : [];
}

/**
 * Les alertes : déploiement désaligné ou en retard, API injoignable, sauvegarde ou contrôle de restauration en échec, manqué ou jamais
 * réussi (en prod), tâche en échec, à surveiller ou en retard, passage des notifications en échec ou manqué, CI rouge, pas assez de morceaux pour le défi de demain.
 */
export function alertList({ verdict, apiDown, backup, restoreTest, backupExpected: expected = false, jobs, ci, watch, watchStale: stale, nextChallenge, notifications }: AlertInputs): SystemAlert[] {
  return [
    ...(verdict === 'mismatch' ? [{ key: 'deployMismatch' }] : []),
    ...(verdict === 'pending' ? [{ key: 'deployPending' }] : []),
    ...(apiDown ? [{ key: 'apiDown' }] : []),
    ...backupAlertOf('backup', backup, expected),
    ...backupAlertOf('restore', restoreTest, expected),
    ...jobs.flatMap(job => {
      if (job.diversityRelaxed && job.tone === 'warn') return [{ key: 'diversityRelaxed' }];
      const key = JOB_ALERT_KEY[job.tone];
      return key ? [{ key, subject: job.id }] : [];
    }),
    ...(notifications ? notificationAlerts(notifications) : []),
    ...ci.flatMap(run => (run?.state === 'failure' ? [{ key: 'ciFailure', subject: run.branch }] : [])),
    ...(watch?.state === 'failure' ? [{ key: 'watchFailure' }] : []),
    ...(stale ? [{ key: 'watchStale' }] : []),
    ...(nextChallenge?.kind === 'insufficient' ? [{ key: 'nextChallengeInsufficient' }] : []),
  ];
}

export function alertCount(inputs: AlertInputs): number {
  return alertList(inputs).length;
}

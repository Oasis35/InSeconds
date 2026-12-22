// Les jours sont des textes `aaaa-mm-jj` (jour UTC), comme dans `dashboard.ts`.

/** Une ligne de la page Audience : un groupe de joueurs (une source d'arrivée, une classe d'appareil, ou tous) et ses retours. */
export interface CohortRow {
  /** La source (`instagram`, un domaine…), la classe d'appareil (`phone`, `tablet`, `desktop`), `unknown`, ou `all`. */
  key: string;
  /** Les joueurs arrivés sur la période. */
  newPlayers: number;
  day1Eligible: number;
  day1Returned: number;
  day7Eligible: number;
  day7Returned: number;
}

/**
 * L'activité d'un jour : les parties par issue, les joueurs (une partie chacun) et, parmi eux, ceux dont c'est la toute première partie.
 * Ce qui n'est ni terminé, ni abandonné, ni expiré est en cours.
 */
export interface StatsDay {
  day: string;
  completed: number;
  abandoned: number;
  expired: number;
  players: number;
  firstTimePlayers: number;
  /** La médiane des scores des parties terminées ; `null` sans partie terminée. */
  medianScore: number | null;
}

export interface ListenedBucket {
  seconds: number;
  count: number;
}

export interface StatsAnswers {
  total: number;
  artistFound: number;
  titleFound: number;
  byListened: readonly ListenedBucket[];
}

export interface Stats {
  days: number;
  /** Les jours qui ont des parties, du plus ancien au plus récent : les jours sans partie sont absents (`fillDays` les rend). */
  daily: readonly StatsDay[];
  medianScore: number | null;
  /** Les joueurs différents qui ont joué (une partie, tout statut) sur la période. */
  activePlayers: number;
  /** Parmi les arrivés de la période, ceux qui ont joué au moins une partie. */
  arrivedWhoPlayed: number;
  overall: CohortRow;
  sources: readonly CohortRow[];
  devices: readonly CohortRow[];
  answers: StatsAnswers;
}

/** Les périodes proposées, comme côté serveur. */
export const STATS_PERIODS: readonly number[] = [7, 30, 90];
export const DEFAULT_STATS_PERIOD = 30;

/** Part en pourcentage entier ; `null` quand personne n'est encore éligible (pas de 0 % trompeur). */
export function percentOf(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

/** Les joueurs revenus au jour J+1, en pourcentage de ceux qui ont eu le temps de revenir. */
export function day1Rate(row: CohortRow): number | null {
  return percentOf(row.day1Returned, row.day1Eligible);
}

export function day7Rate(row: CohortRow): number | null {
  return percentOf(row.day7Returned, row.day7Eligible);
}

/** Le jour `aaaa-mm-jj` décalé de `delta` jours (jour UTC, sans fuseau). */
export function shiftIsoDay(day: string, delta: number): string {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Le premier jour de jeu : avant lui, pas de défi, donc ni point ni « jour sans partie » (les données d'avant ont été purgées). */
export const GAME_LAUNCH_DAY = '2026-09-15';

/**
 * Un point par jour de la période, de `today - (days - 1)` à `today` : un jour sans partie, absent de la réponse, revient à zéro (et sans
 * médiane) au lieu de disparaître du graphique, ce qui ferait croire à une activité continue.
 */
export function fillDays(daily: readonly StatsDay[], days: number, today: string): StatsDay[] {
  const byDay = new Map(daily.map(d => [d.day, d]));
  return Array.from({ length: days }, (_, index) => shiftIsoDay(today, index - (days - 1)))
    .filter(day => day >= GAME_LAUNCH_DAY)
    .map(day => byDay.get(day) ?? { day, completed: 0, abandoned: 0, expired: 0, players: 0, firstTimePlayers: 0, medianScore: null });
}

/** Sous cet effectif d'éligibles, un taux de retour est trop fragile pour être lu : il s'affiche grisé. */
export const SMALL_COHORT = 10;

export function isSmallCohort(eligible: number): boolean {
  return eligible < SMALL_COHORT;
}

/** Les joueurs arrivés sur la période dont on n'a pas noté la source (arrivés avant qu'on la note, ou par lien de connexion). */
export function unknownSourceCount(stats: Pick<Stats, 'overall' | 'sources'>): number {
  return Math.max(0, stats.overall.newPlayers - stats.sources.reduce((sum, s) => sum + s.newPlayers, 0));
}

// Les jours sont des textes `aaaa-mm-jj` (jour UTC), comme dans `dashboard.ts`.

/** Les chiffres d'une période de la page Audience. */
export interface AudienceFigures {
  /** Les joueurs par jour, en moyenne, à une décimale. */
  playersPerDay: number;
  /** Au moins 4 jours joués sur les 7 derniers de la période. */
  regulars: number;
  /** Les nouveaux qui ont rejoué une semaine après leur arrivée, parmi `stayedEligible` (ceux dont ce jour tombe dans la période). */
  stayed: number;
  stayedEligible: number;
}

/** Sept jours pleins à partir de `start` ; chaque joueur y compte une fois : habitué d'abord, sinon nouveau, sinon autre. */
export interface AudienceWeek {
  start: string;
  regulars: number;
  others: number;
  newcomers: number;
}

/** Les arrivés d'une source et ceux qui sont revenus ; « éligible » : le jour du retour est déjà passé. */
export interface AudienceSource {
  /** `instagram`, `tiktok`, `share`, `story`, `direct`, `search`, `other` ou `unknown` (sans source notée). */
  key: string;
  arrived: number;
  day1Eligible: number;
  day1Returned: number;
  day7Eligible: number;
  day7Returned: number;
}

export interface Stats {
  days: number;
  current: AudienceFigures;
  /** La période d'avant, de même durée ; `null` si le jeu n'existait pas encore à son début, ou si ses parties sont déjà purgées. */
  previous: AudienceFigures | null;
  /** De la plus ancienne à la plus récente. */
  weeks: readonly AudienceWeek[];
  sources: readonly AudienceSource[];
  /** Toutes les arrivées comptent ; sinon, seulement celles de qui a joué à ce mode le jour même. */
  everyArrival: boolean;
}

/** Les périodes proposées, comme côté serveur. */
export const STATS_PERIODS: readonly number[] = [7, 30, 90];
export const DEFAULT_STATS_PERIOD = 30;

/** L'écart avec la période d'avant, à une décimale (pas de 0,30000000000000004) ; `null` sans période d'avant. */
export function gapWith(current: number, previous: number | undefined): number | null {
  return previous === undefined ? null : Math.round((current - previous) * 10) / 10;
}

/** Les revenus d'une source ; `null` quand personne n'a encore eu le temps de revenir (pas de 0 trompeur). */
export function returnedOrNull(returned: number, eligible: number): number | null {
  return eligible > 0 ? returned : null;
}

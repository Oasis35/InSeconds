// Les jours sont des textes `aaaa-mm-jj` (jour UTC), comme dans `dashboard.ts`.

/** Ce qu'un mode a donné un jour : des totaux, aucun joueur. */
export interface ModeDay {
  day: string;
  games: number;
  /** Les parties terminées ce jour-là ; absent quand le mode ne le dit pas. */
  finished?: number;
  /** Les joueurs différents de ce jour : ils ne s'additionnent pas d'un jour à l'autre. */
  players: number;
  /** Le troisième chiffre du mode (défis créés, réponses). */
  extra: number;
}

export interface ModeActivity {
  /** Le jour en cours, encore en train de monter. */
  today: ModeDay;
  /** Les jours terminés, sans trou, du plus ancien au plus récent. */
  days: readonly ModeDay[];
}

/** « Tout » : depuis le premier jour connu. */
export const ALL_DAYS = 0;
export const MODE_PERIODS: readonly number[] = [7, 30, 90, ALL_DAYS];
export const DEFAULT_MODE_PERIOD = 30;

/** Au-delà, une barre par jour ne se lit plus sur un téléphone : une barre par mois. */
const MAX_DAILY_BARS = 90;

export interface ModeFigures {
  games: number;
  finished: number | null;
  /** En moyenne, à une décimale. */
  playersPerDay: number;
  extra: number;
}

/** Les derniers jours terminés d'une période (tous avec `ALL_DAYS`). */
export function daysOfPeriod(days: readonly ModeDay[], period: number): readonly ModeDay[] {
  return period === ALL_DAYS ? days : days.slice(-period);
}

export function modeFigures(days: readonly ModeDay[]): ModeFigures {
  const sum = (value: (day: ModeDay) => number) => days.reduce((total, day) => total + value(day), 0);
  return {
    games: sum(d => d.games),
    finished: days.some(d => d.finished !== undefined) ? sum(d => d.finished ?? 0) : null,
    playersPerDay: days.length === 0 ? 0 : Math.round((sum(d => d.players) / days.length) * 10) / 10,
    extra: sum(d => d.extra),
  };
}

export interface GamesBar {
  label: string;
  games: number;
}

/** Les parties en barres : une par jour (`jj/mm`), ou une par mois (`mm/aaaa`) quand les jours sont trop nombreux. */
export function gamesBars(days: readonly ModeDay[]): { byMonth: boolean; bars: readonly GamesBar[] } {
  if (days.length <= MAX_DAILY_BARS) return { byMonth: false, bars: days.map(d => ({ label: `${d.day.slice(8, 10)}/${d.day.slice(5, 7)}`, games: d.games })) };
  const months = new Map<string, number>();
  for (const { day, games } of days) months.set(day.slice(0, 7), (months.get(day.slice(0, 7)) ?? 0) + games);
  return { byMonth: true, bars: [...months].map(([month, games]) => ({ label: `${month.slice(5, 7)}/${month.slice(0, 4)}`, games })) };
}

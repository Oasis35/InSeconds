// Les jours de jeu sont des textes `aaaa-mm-jj` : un jour UTC, sans fuseau.

export interface DayActivity {
  day: string;
  playerCount: number;
}

export interface PlayerBreakdown {
  totalGuests: number;
  totalRegistered: number;
  activeLast7Days: number;
  activeLast30Days: number;
}

/** Les joueurs arrivés par une source : `instagram`, `share`, `direct`, `other`, ou le domaine d'un site (`google.com`). */
export interface ArrivalCount {
  source: string;
  count: number;
}

/** Les chiffres d'un jour qui a un défi. */
export interface DayKpis {
  day: string;
  completedCount: number;
  abandonedCount: number;
  expiredCount: number;
  pendingCount: number;
  totalSessions: number;
  /** En pourcentage, de 0 à 100. */
  completionRate: number;
  medianScore: number | null;
  /** Les joueurs dont c'est la toute première partie du jeu du jour. */
  newPlayersCount: number;
  /** Les comptes ouverts ce jour-là (jour UTC). */
  accountsCreatedCount: number;
  /** Parmi ceux qui ont fini, ceux dont c'est la toute première partie ; les autres sont des habitués. */
  firstTimeFinishersCount: number;
  /** Les joueurs arrivés ce jour-là, par source, la plus fréquente d'abord. */
  arrivals: readonly ArrivalCount[];
}

export interface Dashboard {
  /** Activité des 30 derniers jours, du plus ancien au plus récent. */
  activity: readonly DayActivity[];
  players: PlayerBreakdown;
  /** Les jours qui ont un défi, du plus récent au plus ancien. */
  availableDays: readonly string[];
  /** `null` si le jour demandé n'a pas de défi. */
  kpis: DayKpis | null;
}

const KNOWN_SOURCES: ReadonlySet<string> = new Set(['instagram', 'tiktok', 'share', 'direct', 'other']);

/** La clé i18n d'une source connue (`admin.sources.instagram`) ; `null` pour un domaine, qui s'affiche tel quel. */
export function sourceLabelKey(source: string): string | null {
  return KNOWN_SOURCES.has(source) ? `admin.sources.${source}` : null;
}

/** Une part de la barre des sources : une source, ou `null` pour le reste réuni (« Autres »). */
export interface ArrivalShare {
  source: string | null;
  count: number;
  /** En pourcentage, arrondi à l'unité. */
  percent: number;
}

/**
 * Les parts de la barre « D'où viennent les nouveaux » : les `top` sources les plus fréquentes, puis le reste réuni (dont `other`) ;
 * vide sans arrivée.
 */
export function arrivalShares(arrivals: readonly ArrivalCount[], top = 3): ArrivalShare[] {
  const total = arrivals.reduce((sum, a) => sum + a.count, 0);
  if (total === 0) return [];
  const named = arrivals.filter(a => a.source !== 'other').slice(0, top);
  const rest = total - named.reduce((sum, a) => sum + a.count, 0);
  const shares: ArrivalShare[] = named.map(a => ({ source: a.source, count: a.count, percent: Math.round((a.count / total) * 100) }));
  if (rest > 0) shares.push({ source: null, count: rest, percent: Math.round((rest / total) * 100) });
  return shares;
}


/** Un jour `aaaa-mm-jj` valide (celui de l'adresse `?jour=`), sinon `null`. */
export function parseDay(value: string | null | undefined): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

/** Aujourd'hui, en jour UTC de jeu. */
export function todayUtc(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function totalPlayers(activity: readonly DayActivity[]): number {
  return activity.reduce((sum, day) => sum + day.playerCount, 0);
}

export function maxDailyPlayers(activity: readonly DayActivity[]): number {
  return Math.max(0, ...activity.map(day => day.playerCount));
}

/**
 * Un point par jour, des `days` derniers jours finissant à `today` (pas avant `firstDay`) : un jour sans partie, absent de la réponse, est
 * à zéro au lieu de disparaître du graphique.
 */
export function fillActivity(activity: readonly DayActivity[], days: number, today: string, firstDay: string): DayActivity[] {
  const byDay = new Map(activity.map(a => [a.day, a.playerCount]));
  return Array.from({ length: days }, (_, index) => addDays(today, index - (days - 1)))
    .filter(day => day >= firstDay)
    .map(day => ({ day, playerCount: byDay.get(day) ?? 0 }));
}

/** Couleur du taux de complétion (jeton CSS). */
export function completionRateColor(rate: number): string {
  if (rate >= 70) return 'var(--color-success)';
  if (rate >= 40) return 'var(--color-warn)';
  return 'var(--color-fail)';
}

function indexOfDay(availableDays: readonly string[], selected: string | null): number {
  return selected === null ? -1 : availableDays.indexOf(selected);
}

/**
 * Le jour voisin dans la liste des jours disponibles (du plus récent au plus ancien) : `delta` > 0
 * va vers le futur, < 0 vers le passé. Un jour sélectionné absent de la liste (aujourd'hui sans
 * défi) repart du plus récent. `null` au bout de la liste.
 */
export function shiftDay(availableDays: readonly string[], selected: string | null, delta: number): string | null {
  if (availableDays.length === 0) return null;
  const index = indexOfDay(availableDays, selected);
  const next = index === -1 ? 0 : index - delta;
  return next >= 0 && next < availableDays.length ? availableDays[next] : null;
}

export function canGoToPreviousDay(availableDays: readonly string[], selected: string | null): boolean {
  if (availableDays.length === 0) return false;
  return indexOfDay(availableDays, selected) < availableDays.length - 1;
}

export function canGoToNextDay(availableDays: readonly string[], selected: string | null): boolean {
  if (availableDays.length === 0) return false;
  return indexOfDay(availableDays, selected) > 0;
}

/** Un jour en toutes lettres (« lundi 5 octobre »), sans passer par le fuseau du navigateur. */
export function formatDayLong(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${day}T12:00:00Z`));
}

/** Un jour en abrégé (« 5 oct. »). */
export function formatDayShort(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(`${day}T12:00:00Z`));
}

/** Une case du calendrier d'un mois : `day` vide pour une case de remplissage, `selectable` faux pour un jour hors des bornes. */
export interface CalendarCell {
  day: string | null;
  /** Le numéro du jour dans le mois (1 à 31), `null` pour une case de remplissage. */
  dayOfMonth: number | null;
  selectable: boolean;
}

/** Le jour `aaaa-mm-jj` décalé de `delta` jours, sans fuseau. */
export function addDays(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Les mois `aaaa-mm` de `first` à `last` inclus, du plus ancien au plus récent. */
export function monthsBetween(first: string, last: string): string[] {
  const months: string[] = [];
  for (let m = first; m <= last && months.length < 240; m = shiftCalendarMonth(m, 1)) months.push(m);
  return months;
}

/** Le mois voisin (`delta` = 1 ou -1) d'un mois `aaaa-mm`, sans fuseau. */
export function shiftCalendarMonth(month: string, delta: 1 | -1): string {
  const [year, number] = month.split('-').map(Number);
  const date = new Date(Date.UTC(year, number - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

/**
 * Les cases d'un mois, semaine commençant le lundi : des cases vides jusqu'au premier jour, puis un jour par case ;
 * `selectable` dit si le jour est entre `minDay` et `maxDay` (inclus).
 */
export function calendarCells(month: string, minDay: string, maxDay: string): CalendarCell[] {
  const [year, number] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const cells: CalendarCell[] = Array.from({ length: lead }, () => ({ day: null, dayOfMonth: null, selectable: false }));
  for (let d = 1; d <= length; d++) {
    const day = `${month}-${String(d).padStart(2, '0')}`;
    cells.push({ day, dayOfMonth: d, selectable: day >= minDay && day <= maxDay });
  }
  return cells;
}

/** Combien de joueurs ont trouvé le morceau en écoutant ce palier. */
export interface GuessTimeBucket {
  readonly seconds: number;
  readonly count: number;
}

/** Les chiffres d'un morceau d'un défi : taux de réussite, prolongation, écoute moyenne, répartition des temps. */
export interface ChallengeTrackStats {
  readonly position: number;
  readonly artist: string;
  readonly title: string;
  readonly totalAnswers: number;
  readonly artistCorrectRate: number;
  readonly titleCorrectRate: number;
  readonly extendedRate: number;
  readonly avgListenedSeconds: number | null;
  readonly guessTimeDistribution: readonly GuessTimeBucket[];
  readonly notFoundCount: number;
}

/** Un joueur d'un défi : l'état de sa partie et son score. `pseudo` n'existe que pour un compte (jamais un invité). */
export interface ChallengePlayer {
  readonly playerId: string;
  readonly status: string;
  readonly score: number;
  readonly pseudo: string | null;
}

/** Une tranche de l'égaliseur des scores d'un défi. */
export interface ChallengeScoreBucket {
  readonly minScore: number;
  readonly maxScore: number;
  readonly count: number;
}

/** Les stats d'un défi. Les jours sont en texte `aaaa-mm-jj`. */
export interface ChallengeStats {
  readonly id: number;
  readonly date: string;
  readonly playerCount: number;
  readonly pendingCount: number;
  readonly abandonedCount: number;
  readonly expiredCount: number;
  readonly scoreMin: number | null;
  readonly scoreMax: number | null;
  readonly scoreAvg: number | null;
  readonly scoreMedian: number | null;
  /** Nombre de morceaux × meilleur palier : la borne haute de l'égaliseur. */
  readonly maxPossibleScore: number;
  /** L'égaliseur des scores des parties terminées, en nombres de joueurs. */
  readonly scoreDistribution: readonly ChallengeScoreBucket[];
  readonly tracks: readonly ChallengeTrackStats[];
  readonly players: readonly ChallengePlayer[];
  /** Instant où la photo des chiffres a été figée ; `null` si les chiffres sont calculés en direct. */
  readonly computedAt: string | null;
  readonly canRecompute: boolean;
}

/** Le compte rendu d'un recalcul de tous les jours figés : les jours refaits, et ceux en échec (`aaaa-mm-jj`, leur ancienne photo est intacte). */
export interface RecomputeAllResult {
  readonly recomputed: number;
  readonly failed: readonly string[];
}

/** Une lecture des stats : des défis (un mois, ou les plus récents), tous les mois qui ont un défi et le nombre de défis. */
export interface ChallengeStatsPage {
  readonly challenges: readonly ChallengeStats[];
  readonly months: readonly string[];
  readonly totalCount: number;
}

/**
 * Les mois lus en entier par une page des défis les plus récents : tous ceux de la page, sauf le plus ancien quand des défis
 * manquent (il peut en avoir d'autres, plus anciens que la page).
 */
export function completeMonths(page: ChallengeStatsPage): string[] {
  const months = availableMonths(page.challenges);
  return page.challenges.length >= page.totalCount ? months : months.slice(0, -1);
}

/** Le défi `incoming` remplace celui de même identifiant, les autres s'ajoutent ; du plus récent au plus ancien. */
export function mergeChallenges(current: readonly ChallengeStats[], incoming: readonly ChallengeStats[]): ChallengeStats[] {
  const ids = new Set(incoming.map(c => c.id));
  return [...current.filter(c => !ids.has(c.id)), ...incoming].sort((a, b) => b.date.localeCompare(a.date));
}

const SHORT_ID_LENGTH = 8;
const KNOWN_STATUSES: ReadonlySet<string> = new Set(['Completed', 'Pending', 'Abandoned', 'Expired']);

/** `2026-10-05` → `05/10/2026`, le format des dates du tableau des défis de la page Jour. */
export function formatDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}/${month}/${year}`;
}

/** Ce que l'égaliseur dessine pour un défi vu de l'admin : personne en orange (l'admin connecté n'est pas mis en valeur), pas de « mieux que ». */
export function challengeScoreChart(challenge: ChallengeStats) {
  return {
    yourScore: null, medianScore: challenge.scoreMedian, minScore: challenge.scoreMin, maxScore: challenge.scoreMax,
    maxPossibleScore: challenge.maxPossibleScore, scoreDistribution: challenge.scoreDistribution, betterThanPercent: null,
  };
}

/** Le mois (`aaaa-mm`) d'un jour `aaaa-mm-jj`. */
export function monthOf(day: string): string {
  return day.slice(0, 7);
}

/** `2026-10` → `Octobre 2026` (`fr`), `October 2026` (`en`) : dans la langue de l'admin, avec une majuscule. */
export function formatMonth(month: string, locale: string): string {
  const label = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${month}-01T12:00:00Z`));
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

/** Une année de la grille des mois : ses mois, avec leur nom court (« oct. ») dans la langue de l'admin. */
export interface YearMonths {
  readonly year: string;
  readonly months: readonly { readonly key: string; readonly name: string }[];
}

/** Les mois `aaaa-mm` rangés par année, du plus ancien au plus récent. */
export function monthsByYear(months: readonly string[], locale: string): YearMonths[] {
  const names = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
  const sorted = [...months].sort((a, b) => a.localeCompare(b));
  return [...new Set(sorted.map(key => key.slice(0, 4)))].map(year => ({
    year,
    months: sorted.filter(key => key.startsWith(year)).map(key => ({ key, name: names.format(new Date(`${key}-01T12:00:00Z`)) })),
  }));
}

/** Les mois qui ont au moins un défi, du plus récent au plus ancien, sans doublon. */
export function availableMonths(...lists: readonly (readonly { readonly date: string }[])[]): string[] {
  const months = new Set(lists.flatMap(list => list.map(item => monthOf(item.date))));
  return [...months].sort((a, b) => b.localeCompare(a));
}

/**
 * Le mois à afficher : celui demandé s'il a des défis, sinon le mois courant s'il en a, sinon le plus
 * récent (la liste est triée du plus récent au plus ancien) ; à défaut de tout défi, le mois courant.
 */
export function resolveMonth(requested: string | null, months: readonly string[], current: string): string {
  if (requested !== null && months.includes(requested)) return requested;
  if (months.includes(current)) return current;
  return months[0] ?? current;
}

/**
 * Le mois voisin de `month` dans la liste des mois qui ont un défi (du plus récent au plus ancien) : `delta` > 0 va vers le plus récent,
 * < 0 vers le plus ancien. `null` au bout de la liste, ou si le mois n'y est pas.
 */
export function neighbourMonth(months: readonly string[], month: string, delta: 1 | -1): string | null {
  const index = months.indexOf(month);
  return index === -1 ? null : (months[index - delta] ?? null);
}

export function inMonth<T extends { readonly date: string }>(items: readonly T[], month: string): T[] {
  return items.filter(item => monthOf(item.date) === month);
}

/** Les 8 premiers caractères d'un identifiant de joueur : ce qu'on affiche à la place d'un pseudo. */
export function shortId(playerId: string): string {
  return playerId.slice(0, SHORT_ID_LENGTH);
}

/** Le pseudo d'un compte, sinon l'identifiant court (un invité n'a pas de pseudo). */
export function playerLabel(player: ChallengePlayer): string {
  return player.pseudo ?? shortId(player.playerId);
}

/** Les joueurs du défi qui ont un compte (un pseudo), parmi ceux qui l'ont joué. */
export function accountPlayerCount(challenge: ChallengeStats): number {
  return challenge.players.filter(player => player.pseudo !== null).length;
}

/** Les joueurs du défi sans compte (un joueur supprimé depuis, qui n'a plus de pseudo, compte aussi ici). */
export function guestPlayerCount(challenge: ChallengeStats): number {
  return challenge.players.length - accountPlayerCount(challenge);
}

export function statusLabelKey(status: string): string | null {
  return KNOWN_STATUSES.has(status) ? `admin.players.status.${status}` : null;
}

/** Couleur du point de statut devant un chip dont la partie n'est pas terminée. */
export function statusDotColor(status: string): string {
  if (status === 'Abandoned') return 'var(--color-warn)';
  if (status === 'Pending') return 'var(--text-faint)';
  return 'var(--text-muted)';
}

export interface ChipColors {
  readonly bg: string;
  readonly border: string;
  readonly text: string;
}

function hueOf(playerId: string): number {
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) hash = (hash * 31 + (playerId.codePointAt(i) ?? 0)) >>> 0;
  return hash % 360;
}

/** Teinte déterministe tirée de l'identifiant : un même joueur garde sa couleur d'un défi à l'autre. */
export function chipColors(playerId: string): ChipColors {
  const hue = hueOf(playerId);
  return {
    bg: `hsl(${hue} 70% 55% / 0.18)`,
    border: `hsl(${hue} 65% 62% / 0.42)`,
    text: `hsl(${hue} 85% 82%)`,
  };
}

/** Couleur d'un taux de réussite (pas de la prolongation, dont un taux haut n'est ni bon ni mauvais). */
export function rateColor(rate: number): string {
  if (rate >= 60) return 'var(--color-success)';
  if (rate >= 30) return 'var(--color-warn)';
  return 'var(--color-fail)';
}

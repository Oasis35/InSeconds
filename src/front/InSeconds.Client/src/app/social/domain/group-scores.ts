/**
 * Le classement d'un groupe, un par mode de jeu qui donne un score (aujourd'hui le Défi du jour), tel que le serveur le rend au joueur qui regarde : le jour (score de la partie finie, montré seulement
 * à qui a fini son défi) et la semaine glissante (somme des sept derniers jours, un jour manqué vaut 0). Les dates sont des jours `aaaa-mm-jj`.
 */

/** Un membre au classement du jour : `rank` et `score` vides s'il n'a pas fini sa partie, ou tant que le joueur n'a pas fini la sienne. */
export interface TodayScoreEntry {
  readonly rank: number | null;
  readonly pseudo: string;
  readonly isMe: boolean;
  /** Il a fini sa partie du jour : qui a joué n'est pas un secret, son score si. */
  readonly played: boolean;
  readonly score: number | null;
}

/** Un membre au classement de la semaine : `rank` et `points` vides s'il n'a fini aucune partie sur la semaine. */
export interface WeekScoreEntry {
  readonly rank: number | null;
  readonly pseudo: string;
  readonly isMe: boolean;
  readonly points: number | null;
  /** Les jours de la semaine où il a fini une partie, du plus ancien au plus récent. */
  readonly playedDays: readonly string[];
}

/** Le classement d'un groupe dans un mode de jeu. */
export interface ModeScores {
  /** Le nom stable du mode (`daily`). */
  readonly mode: string;
  /** Le jour de jeu en cours (jour UTC). */
  readonly day: string;
  /** Le joueur a fini son défi du jour : « Aujourd'hui » est ouvert. */
  readonly todayRevealed: boolean;
  /** La longueur de la semaine glissante (7). */
  readonly weekDays: number;
  readonly today: readonly TodayScoreEntry[];
  readonly week: readonly WeekScoreEntry[];
}

/** Les scores d'un groupe, un classement par mode servi ; vide si le serveur n'en rend pas (aucun mode ne donne de score). */
export interface GroupScores {
  readonly groupId: number;
  readonly name: string;
  readonly modes: readonly ModeScores[];
}

/** Où jouer le défi d'un mode (« Jouer » du classement fermé) ; un mode inconnu mène à l'accueil. */
const MODE_PLAY_LINKS: Readonly<Record<string, string>> = { daily: '/daily' };

export function playLinkOf(mode: string): string {
  return MODE_PLAY_LINKS[mode] ?? '/';
}

/** Une ligne d'un classement par score, prête à afficher : la valeur (points ou score) et, pour la semaine, ses jours joués. */
export interface ScoreRow {
  readonly rank: number | null;
  readonly pseudo: string;
  readonly isMe: boolean;
  /** Points de la semaine ou score du jour ; vide : « pas encore joué ». */
  readonly value: number | null;
  /** Un drapeau par jour de la semaine, du plus ancien au jour en cours : `true` s'il l'a joué. Vide pour le jour. */
  readonly days: readonly boolean[] | null;
}

/** Les vues du classement d'un groupe : la semaine (par défaut) et le jour. */
export type GroupView = 'week' | 'today';

/** La vue demandée par l'adresse (`?period=`) ; absente ou inconnue : la semaine. */
export function groupViewOf(period: string | null): GroupView {
  return period === 'today' ? 'today' : 'week';
}

/** Le jour `aaaa-mm-jj` décalé de `days` jours (calcul en UTC, sans heure d'été). */
export function addDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date + days)).toISOString().slice(0, 10);
}

/** Les jours de la semaine qui finit `day`, du plus ancien au plus récent. */
export function weekOf(day: string, weekDays: number): string[] {
  return Array.from({ length: weekDays }, (_, index) => addDays(day, index - weekDays + 1));
}

/** Les jours de la semaine d'un membre : un drapeau par jour, vrai s'il l'a joué. */
export function weekDots(day: string, weekDays: number, playedDays: readonly string[]): boolean[] {
  const played = new Set(playedDays);
  return weekOf(day, weekDays).map(date => played.has(date));
}

/** Les lignes de la semaine. */
export function weekRows(scores: ModeScores): ScoreRow[] {
  return scores.week.map(entry => ({
    rank: entry.rank, pseudo: entry.pseudo, isMe: entry.isMe, value: entry.points,
    days: weekDots(scores.day, scores.weekDays, entry.playedDays),
  }));
}

/** Les lignes du jour (à n'afficher que si `todayRevealed`). */
export function todayRows(scores: ModeScores): ScoreRow[] {
  return scores.today.map(entry => ({ rank: entry.rank, pseudo: entry.pseudo, isMe: entry.isMe, value: entry.score, days: null }));
}

/**
 * Le classement d'un groupe sur le défi d'un jour (la page d'un jour de l'historique) : le score de chaque membre qui a fini sa partie ce jour-là.
 * `revealed` est faux tant que le joueur peut encore jouer ce défi : aucune ligne n'a alors de rang ni de score.
 */
export interface GroupDayScores {
  readonly groupId: number;
  readonly name: string;
  /** `aaaa-mm-jj`. */
  readonly day: string;
  readonly revealed: boolean;
  readonly entries: readonly TodayScoreEntry[];
}

/** Combien de membres ont joué aujourd'hui, sur combien : la petite tuile « joué 2/5 ». */
export function crewOf(today: readonly TodayScoreEntry[]): { readonly played: number; readonly total: number } {
  return { played: today.filter(entry => entry.played).length, total: today.length };
}

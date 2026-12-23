/** Les réponses d'un jour passé (#407) : ce que tout le monde voit, et ce que le joueur reconnu y a fait. TypeScript pur. */

/** Part des réponses trouvées à ce palier d'écoute (en %). */
export interface ArchiveGuessStep {
  readonly durationSeconds: number;
  readonly percent: number;
}

/** Une colonne de l'égaliseur : part des joueurs (en %) dont le score tombe dans la tranche. */
export interface ArchiveScoreBucket {
  readonly minScore: number;
  readonly maxScore: number;
  readonly percent: number;
}

/** Un morceau d'un jour passé ; ses pourcentages sont vides sous le seuil de joueurs. */
export interface ArchiveTrack {
  readonly position: number;
  readonly artist: string;
  readonly title: string;
  readonly releaseYear: number | null;
  readonly deezerTrackId: number;
  readonly coverUrl: string | null;
  readonly artistFoundPercent: number | null;
  readonly titleFoundPercent: number | null;
  readonly guessSteps: readonly ArchiveGuessStep[];
  readonly notFoundPercent: number | null;
}

/** Un jour publié (`GET /api/daily/archive/{date}`). Que des pourcentages : jamais un nombre de joueurs. */
export interface ArchiveDay {
  /** `aaaa-mm-jj`. */
  readonly date: string;
  readonly previousDate: string | null;
  readonly nextDate: string | null;
  /** Assez de joueurs ce jour-là pour montrer des statistiques (le seuil est appliqué par le serveur). */
  readonly hasStats: boolean;
  readonly medianScore: number | null;
  readonly minScore: number | null;
  readonly maxScore: number | null;
  readonly maxPossibleScore: number;
  readonly scoreDistribution: readonly ArchiveScoreBucket[];
  readonly tracks: readonly ArchiveTrack[];
}

export interface ArchiveMyAnswer {
  readonly position: number;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly listenedSeconds: number;
  readonly score: number;
}

/** Ce que le joueur reconnu a fait ce jour-là (`GET /api/daily/archive/{date}/me`) ; `played` à faux : rien d'autre. */
export interface ArchiveMe {
  readonly played: boolean;
  readonly score: number | null;
  readonly betterThanPercent: number | null;
  readonly answers: readonly ArchiveMyAnswer[];
}

export const NOBODY: ArchiveMe = { played: false, score: null, betterThanPercent: null, answers: [] };

const DATE_TEXT = /^\d{4}-\d{2}-\d{2}$/;

/** Une date `aaaa-mm-jj` qui existe (le 31 février n'en est pas une). */
export function isDateText(value: string | null | undefined): value is string {
  if (!value || !DATE_TEXT.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** La position du morceau le plus raté (le plus de « rien trouvé », le premier en cas d'égalité) ; vide sans statistiques ou si personne n'a raté. */
export function mostMissedPosition(day: ArchiveDay): number | null {
  if (!day.hasStats) return null;
  let best: ArchiveTrack | null = null;
  for (const track of day.tracks) {
    if ((track.notFoundPercent ?? 0) > (best?.notFoundPercent ?? 0)) best = track;
  }
  return best?.position ?? null;
}

/** Les artistes du jour pour le titre de la page : les trois premiers, différents, suivis de « … » s'il y en a d'autres. */
export function artistsSummary(day: ArchiveDay, max = 3): string {
  const artists = [...new Set(day.tracks.map(t => t.artist))];
  return artists.slice(0, max).join(', ') + (artists.length > max ? '…' : '');
}

/** Ce que le joueur a fait sur un morceau, par position. */
export function answerAt(me: ArchiveMe, position: number): ArchiveMyAnswer | null {
  return me.answers.find(a => a.position === position) ?? null;
}

/** La tuile du jour de l'accueil : le jour de la semaine en abrégé (« ven. ») et le numéro du jour (« 18 »). */
export interface GameDayTile {
  readonly weekday: string;
  readonly day: string;
}

/** La tuile d'un jour du jeu dans la langue, en UTC comme le jour de jeu. */
export function gameDayTile(dateText: string, lang: 'fr' | 'en'): GameDayTile {
  const [y, m, d] = dateText.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const locale = lang === 'en' ? 'en-GB' : 'fr-FR';
  return {
    weekday: new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' }).format(date),
    day: String(d),
  };
}

/** Une date du jeu dans la langue : « 21 octobre 2026 », ou avec le jour et sans l'année : « mardi 21 octobre ». */
export function formatGameDate(dateText: string, lang: 'fr' | 'en', style: 'long' | 'weekday' = 'long'): string {
  const [y, m, d] = dateText.split('-').map(Number);
  const options: Intl.DateTimeFormatOptions = style === 'weekday'
    ? { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }
    : { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' };
  return new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'fr-FR', options).format(new Date(Date.UTC(y, m - 1, d)));
}

/** Un morceau de la veille sur l'accueil : son artiste et la part des joueurs qui y ont trouvé quelque chose. */
export interface YesterdayTrack {
  readonly position: number;
  readonly artist: string;
  readonly title: string;
  readonly foundPercent: number;
}

/** « Hier » : ses morceaux et le plus dur, celui que marque aussi la page du jour (`mostMissedPosition`) ; aucun si personne n'en a raté. */
export interface Yesterday {
  readonly date: string;
  readonly tracks: readonly YesterdayTrack[];
  readonly hardest: YesterdayTrack | null;
}

/** Ce que l'accueil montre d'un jour publié ; `null` sous le seuil de joueurs (le serveur ne donne alors aucun pourcentage). */
export function yesterdayOf(day: ArchiveDay): Yesterday | null {
  if (!day.hasStats) return null;
  const tracks = day.tracks.flatMap(({ position, artist, title, notFoundPercent }) =>
    notFoundPercent === null ? [] : [{ position, artist, title, foundPercent: 100 - notFoundPercent }]);
  if (tracks.length === 0) return null;
  const position = mostMissedPosition(day);
  return { date: day.date, tracks, hardest: tracks.find(track => track.position === position) ?? null };
}

/** État d'une partie dans l'historique d'un joueur. */
export type PlayerGameStatus = 'Completed' | 'Pending' | 'Abandoned' | 'Expired';

/** Un compte inscrit, tel que l'onglet Joueurs l'affiche. Les instants sont des textes ISO avec fuseau. */
export interface RegisteredPlayer {
  id: string;
  pseudo: string | null;
  email: string | null;
  createdAt: string;
  lastSeenAt: string | null;
  gamesPlayed: number;
  isAdmin: boolean;
  /** Ses droits (clés `module.nom`, par ordre alphabétique) : les pastilles de la liste, les interrupteurs de la carte ouverte. */
  permissions: readonly string[];
  /** Série effective (0 si cassée). */
  currentStreak: number;
  streakFreezes: number;
  streakProtected: boolean;
  /** Ses notifications, `null` ou absent : aucune activée. */
  notifications?: PlayerNotifications | null;
}

/** Ce qu'est devenu l'envoi d'essai vers un appareil. */
export interface NotificationTestResult {
  readonly device: string;
  readonly outcome: 'sent' | 'gone' | 'failed';
}

/** Ce qu'un joueur reçoit : ses appareils abonnés et connectés. */
export interface PlayerNotifications {
  readonly devices: readonly string[];
  /** Sans compte : absent de la liste des joueurs. */
  readonly guest?: boolean;
}

/** Une partie de l'historique (30 derniers jours) ; `date` est le jour du défi (`aaaa-mm-jj`). */
export interface PlayerGame {
  date: string;
  status: PlayerGameStatus;
  /** Seulement pour une partie terminée. */
  score: number | null;
  freezesUsed: number;
  freezeEarned: boolean;
}

const STATUSES: readonly PlayerGameStatus[] = ['Completed', 'Pending', 'Abandoned', 'Expired'];

/** Un statut inconnu de l'API est montré comme une partie inachevée. */
export function toGameStatus(value: string): PlayerGameStatus {
  return (STATUSES as readonly string[]).includes(value) ? (value as PlayerGameStatus) : 'Expired';
}

/**
 * L'email tel que l'onglet Joueurs le montre avant un clic (minimisation, RGPD) : la première lettre,
 * puis le domaine (`c•••@gmail.com`). Sans `@` exploitable : tout masqué.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return '•••';
  return `${email[0]}•••${email.slice(at)}`;
}

/** Filtre texte sur le pseudo ou l'email, sans tenir compte de la casse ni des espaces autour. */
export function filterPlayers(players: readonly RegisteredPlayer[], text: string): readonly RegisteredPlayer[] {
  const query = text.trim().toLowerCase();
  if (!query) return players;
  return players.filter(p =>
    (p.pseudo ?? '').toLowerCase().includes(query) || (p.email ?? '').toLowerCase().includes(query));
}

/** Un droit que l'admin voit (clé `module.nom`) ; `sensitive` : octroi et retrait demandent une confirmation, `grantable` : l'écran peut le donner. */
export interface PermissionDefinition {
  readonly key: string;
  readonly sensitive: boolean;
  readonly grantable: boolean;
}

/** Le compte a ce droit (un admin n'en a aucun d'office). */
export function hasPermission(player: Pick<RegisteredPlayer, 'permissions'>, key: string): boolean {
  return player.permissions.includes(key);
}

/** Une lecture de l'onglet Joueurs : les comptes, et la part des joueurs d'un jour revenus le lendemain (`null` sans joueur sur la période). */
export interface RegisteredPlayersPage {
  readonly players: readonly RegisteredPlayer[];
  /** En pourcentage, cumulé sur 30 jours, invités compris. */
  readonly nextDayReturnRate: number | null;
}

/** Les comptes qui ont une série en cours, par longueur : 1 jour, 2 à 6 jours, 7 jours et plus. */
export interface StreakBuckets {
  readonly oneDay: number;
  readonly short: number;
  readonly long: number;
  readonly total: number;
}

/** Les bornes (incluses) de chaque tranche : un compteur et le filtre qu'il pose lisent la même table. */
const STREAK_RANGES: Readonly<Record<StreakBucketKey, { readonly min: number; readonly max: number }>> = {
  oneDay: { min: 1, max: 1 },
  short: { min: 2, max: 6 },
  long: { min: 7, max: Number.POSITIVE_INFINITY },
};

/** Une tranche de séries : le compteur de l'onglet Joueurs, qui sert aussi de filtre. */
export type StreakBucketKey = 'oneDay' | 'short' | 'long';

/** Le compte est dans cette tranche de série en cours (une série de 0 n'est dans aucune). */
export function inStreakBucket(player: Pick<RegisteredPlayer, 'currentStreak'>, key: StreakBucketKey): boolean {
  const { min, max } = STREAK_RANGES[key];
  return player.currentStreak >= min && player.currentStreak <= max;
}

export function streakBuckets(players: readonly Pick<RegisteredPlayer, 'currentStreak'>[]): StreakBuckets {
  const oneDay = players.filter(p => inStreakBucket(p, 'oneDay')).length;
  const short = players.filter(p => inStreakBucket(p, 'short')).length;
  const long = players.filter(p => inStreakBucket(p, 'long')).length;
  return { oneDay, short, long, total: oneDay + short + long };
}

/** Le droit du rôle admin : montré par le badge « Admin » (pas de pastille), jamais retiré au dernier admin. */
export const ADMIN_PERMISSION = 'players.admin';

/** Le droit de testeur : ouvre les fonctions en test. Un compteur de l'onglet Joueurs le compte et le filtre. */
export const TESTER_PERMISSION = 'players.tester';

/** Le droit de contributeur : propose des morceaux. Un compteur de l'onglet Joueurs le compte et le filtre. */
export const CONTRIBUTE_PERMISSION = 'catalogue.contribute';

/** Un compte est « récent » s'il s'est inscrit depuis ce nombre de jours. */
export const RECENT_SIGNUP_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Le compte s'est inscrit depuis `RECENT_SIGNUP_DAYS` jours ou moins (`now` : instant courant en millisecondes). */
export function isRecentSignup(player: Pick<RegisteredPlayer, 'createdAt'>, now: number): boolean {
  const created = Date.parse(player.createdAt);
  return !Number.isNaN(created) && created >= now - RECENT_SIGNUP_DAYS * DAY_MS;
}

/** Un compteur de l'onglet Joueurs qui sert de filtre : les inscrits récents, les testeurs, ou une tranche de séries. */
export type PlayerCountFilter = 'recent' | 'testers' | 'contributors' | 'notified' | StreakBucketKey;

/** Le compte passe ce filtre de compteur. */
export function matchesCountFilter(player: RegisteredPlayer, filter: PlayerCountFilter, now: number): boolean {
  switch (filter) {
    case 'recent': return isRecentSignup(player, now);
    case 'testers': return hasPermission(player, TESTER_PERMISSION);
    case 'contributors': return hasPermission(player, CONTRIBUTE_PERMISSION);
    case 'notified': return !!player.notifications;
    default: return inStreakBucket(player, filter);
  }
}

/** L'ordre de la liste : les plus récemment vus d'abord (celui de l'API), ou les derniers inscrits d'abord. */
export type PlayerSort = 'lastSeen' | 'created';

export function sortPlayers(players: readonly RegisteredPlayer[], sort: PlayerSort): readonly RegisteredPlayer[] {
  if (sort === 'lastSeen') return players;
  return [...players].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
}

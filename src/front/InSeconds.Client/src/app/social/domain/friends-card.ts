import { GroupScores, ModeScores, TodayScoreEntry } from './group-scores';

/** Un membre sur la carte amis avant que le joueur ait fini son défi : son nom et s'il a joué, jamais un score. */
export interface FriendPresence {
  readonly pseudo: string;
  readonly isMe: boolean;
  readonly played: boolean;
}

/** Les lignes de la carte amis une fois le défi fait. */
export const FRIENDS_TOP_SIZE = 4;

/**
 * Ce que montre la carte amis de l'accueil : un compte sans groupe (créer un groupe), qui a joué dans son groupe tant
 * que son défi reste à faire (sans scores), ou le haut du classement du jour une fois le défi fait.
 */
export type FriendsCardView =
  | { readonly kind: 'no_group' }
  | { readonly kind: 'pending'; readonly groupId: number; readonly name: string; readonly played: number; readonly total: number; readonly members: readonly FriendPresence[] }
  | { readonly kind: 'revealed'; readonly groupId: number; readonly name: string; readonly played: number; readonly total: number; readonly members: readonly FriendPresence[]; readonly top: readonly TodayScoreEntry[] };

/**
 * Les lignes classées du jour sur une carte de `size` lignes : la tête du classement ; si le joueur n'y est pas, il prend la dernière ligne (avec son
 * vrai rang). Vide tant que les scores du jour sont cachés.
 */
export function todayTop(scores: ModeScores, size: number): readonly TodayScoreEntry[] {
  if (!scores.todayRevealed || size <= 0) return [];
  const ranked = scores.today.filter(entry => entry.rank !== null);
  const head = ranked.slice(0, size);
  if (head.some(entry => entry.isMe)) return head;
  const me = ranked.find(entry => entry.isMe);
  return me ? [...head.slice(0, size - 1), me] : head;
}

/** La carte d'un groupe à partir de ses scores (le premier mode servi, le Défi du jour aujourd'hui) ; `null` si le serveur n'en rend aucun (rien à montrer). */
export function groupCardView(scores: GroupScores): FriendsCardView | null {
  const daily = scores.modes[0];
  if (!daily) return null;
  const played = daily.today.filter(entry => entry.played).length;
  const total = daily.today.length;
  // Le joueur d'abord, puis ceux qui ont joué : la rangée se lit « moi, et qui m'attend ».
  const members = [...daily.today]
    .sort((a, b) => Number(b.isMe) - Number(a.isMe) || Number(b.played) - Number(a.played))
    .map(({ pseudo, isMe, played: done }) => ({ pseudo, isMe, played: done }));
  if (daily.todayRevealed) return { kind: 'revealed', groupId: scores.groupId, name: scores.name, played, total, members, top: todayTop(daily, FRIENDS_TOP_SIZE) };
  return { kind: 'pending', groupId: scores.groupId, name: scores.name, played, total, members };
}

/**
 * La phrase « qui a joué », sur les autres : « Julie a joué », « Julie et Max ont joué », « Julie, Max et 2 autres ont joué ». Aucun autre : « Tu as joué », ou
 * « Personne n'a encore joué ».
 */
export function playedPhrase(entries: readonly FriendPresence[]): { readonly key: string; readonly params: Record<string, string | number> } {
  const [a, b, ...others] = entries.filter(entry => entry.played && !entry.isMe).map(entry => entry.pseudo);
  if (a === undefined) return { key: entries.some(entry => entry.played) ? 'social.home.mePlayed' : 'social.scores.playedNone', params: {} };
  if (b === undefined) return { key: 'social.home.playedOne', params: { a } };
  if (others.length === 0) return { key: 'social.home.playedTwo', params: { a, b } };
  return { key: others.length === 1 ? 'social.home.playedOneMore' : 'social.home.playedMany', params: { a, b, count: others.length } };
}

/** Le compte dit par la tuile du groupe à un lecteur d'écran : « 2 sur 5 ont joué ». */
export function playedCountKey(played: number): string {
  if (played === 0) return 'social.scores.playedNone';
  return played === 1 ? 'social.scores.playedCountOne' : 'social.scores.playedCount';
}

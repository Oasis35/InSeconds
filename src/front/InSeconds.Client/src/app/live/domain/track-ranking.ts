import { LiveOther } from './live-state';

/** Une ligne du classement d'un morceau. */
export interface RankedPlayer {
  readonly player: LiveOther;
  readonly you: boolean;
  /** Sa place, la même à égalité de points ; `null` tant qu'il cherche. */
  readonly rank: number | null;
}

/** Des joueurs qu'on ne montre pas un par un, à leur place dans le classement. */
export interface HiddenPlayers {
  readonly hidden: number;
}

export type RankingLine = RankedPlayer | HiddenPlayers;

/** Le classement d'un morceau, sur ses points ; à égalité, le moins écouté puis l'ordre alphabétique. Ceux qui cherchent encore ferment la liste. */
export function rankTrack(you: LiveOther, others: readonly LiveOther[]): readonly RankedPlayer[] {
  const sorted = [you, ...others].sort((a, b) =>
    Number(b.done) - Number(a.done) || b.score - a.score || a.listenedSeconds - b.listenedSeconds || a.pseudo.localeCompare(b.pseudo));
  return sorted.map(player => ({ player, you: player === you, rank: player.done ? 1 + sorted.filter(p => p.done && p.score > player.score).length : null }));
}

/** Les premiers toujours montrés. */
const TOP = 4;

/** Ce qui tient à l'écran : les premiers, le joueur et ses amis ; les autres sont comptés là où ils se trouvent (un seul se montre, il ne prend pas plus de place). */
export const shortRanking = (ranking: readonly RankedPlayer[]): readonly RankingLine[] => shorten(ranking, TOP, line => line.you || line.player.friend);

/** Les `top` premières lignes et celles à garder (`keep`) ; les autres en nombre, à leur place. */
export function shorten<T extends object>(ranking: readonly T[], top: number, keep: (line: T) => boolean): readonly (T | HiddenPlayers)[] {
  const lines: (T | HiddenPlayers)[] = [];
  let hidden: T[] = [];
  const flush = () => {
    if (hidden.length) lines.push(hidden.length === 1 ? hidden[0] : { hidden: hidden.length });
    hidden = [];
  };
  ranking.forEach((line, i) => {
    if (i >= top && !keep(line)) {
      hidden.push(line);
      return;
    }
    flush();
    lines.push(line);
  });
  flush();
  return lines;
}

/** Sa place une fois que tout le monde a fini ; `null` avant (elle bougerait encore), ou seul. */
export function finalStanding(ranking: readonly RankedPlayer[]): { readonly rank: number; readonly total: number } | null {
  const own = ranking.find(r => r.you)?.rank ?? null;
  return own !== null && ranking.length > 1 && ranking.every(r => r.rank !== null) ? { rank: own, total: ranking.length } : null;
}

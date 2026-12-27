/** Une place au classement de fin de partie. */
export interface LiveStanding {
  readonly rank: number;
  readonly pseudo: string;
  readonly you: boolean;
  /** Il partage un groupe avec le joueur. */
  readonly friend: boolean;
  readonly score: number;
}

/** Les premiers, puis le joueur à part s'il n'est pas parmi eux. */
interface Ranking {
  readonly rows: readonly LiveStanding[];
  readonly own: LiveStanding | null;
}

/** Son groupe sur la semaine ; `waiting` : les membres qui n'ont pas encore joué. */
export interface LiveGroupStandings extends Ranking {
  readonly name: string;
  readonly waiting: readonly string[];
}

/** Tous les joueurs du jour (`today`), sinon des sept derniers jours. */
export interface LiveEveryoneStandings extends Ranking {
  readonly today: boolean;
  readonly players: number;
}

/** La meilleure partie de chacun, à la fin d'une partie ; les deux `null` faute de joueurs. */
export interface LiveStandings {
  readonly group: LiveGroupStandings | null;
  readonly everyone: LiveEveryoneStandings | null;
}

export const NO_STANDINGS: LiveStandings = { group: null, everyone: null };

/** Quatre noms tiennent dans la phrase ; au-delà, trois et le nombre des autres. */
const MAX_WAITING = 4;

export function waitingNames(waiting: readonly string[]): { readonly names: readonly string[]; readonly rest: number } {
  if (waiting.length <= MAX_WAITING) return { names: waiting, rest: 0 };
  return { names: waiting.slice(0, MAX_WAITING - 1), rest: waiting.length - MAX_WAITING + 1 };
}

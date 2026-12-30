import { LiveBoardPlayer, LiveOther, LivePlayer, LiveReveal, foundSome } from './live-state';
import { HiddenPlayers, shorten } from './track-ranking';

/** Une ligne du classement de la partie (écran large). */
export interface BoardLine extends LivePlayer {
  readonly you: boolean;
  /** Sa place, la même à égalité ; `null` tant que personne n'a de points. */
  readonly rank: number | null;
  /** Ses points depuis que ce joueur-ci a commencé sa partie, ceux du morceau en cours compris une fois connus. */
  readonly total: number;
  readonly since: number;
  /** `done` : ses points sur ce morceau sont connus (`gain`). */
  readonly state: 'searching' | 'answered' | 'done';
  readonly gain: number;
}

/** Le joueur dans ce classement : ses points d'avant ce morceau, et son résultat une fois connu. */
export interface OwnBoard {
  readonly before: number;
  readonly answered: boolean;
  readonly reveal: LiveReveal | null;
}

/** Le classement de la partie : les points du morceau en cours ne s'ajoutent qu'une fois le résultat de ce joueur connu (piège 31, `others` est vide avant). */
export function rankBoard(own: OwnBoard, board: readonly LiveBoardPlayer[], others: readonly LiveOther[]): readonly BoardLine[] {
  const results = new Map(others.map(o => [o.pseudo, o]));
  const lines = board.map(({ pseudo, friend, answered, points, since }) => {
    const result = results.get(pseudo);
    const gain = result?.done ? result.score : 0;
    return { pseudo, friend, you: false, since, total: points + gain, gain, state: stateOf(!!result?.done, answered) };
  });
  const gain = own.reveal?.score ?? 0;
  const sorted = [{ pseudo: '', friend: false, you: true, since: 1, total: own.before + gain, gain, state: stateOf(own.reveal !== null, own.answered) }, ...lines]
    .sort((a, b) => b.total - a.total || Number(b.you) - Number(a.you) || a.pseudo.localeCompare(b.pseudo));
  const started = sorted[0].total > 0;
  return sorted.map(line => ({ ...line, rank: started ? 1 + sorted.filter(l => l.total > line.total).length : null }));
}

const stateOf = (done: boolean, answered: boolean): BoardLine['state'] => {
  if (done) return 'done';
  return answered ? 'answered' : 'searching';
};

/** Les lignes qui tiennent à côté du jeu sans défiler. */
const TOP = 8;

export const shortBoard = (lines: readonly BoardLine[]): readonly (BoardLine | HiddenPlayers)[] => shorten(lines, TOP, line => line.you || line.friend);

/** Le classement relu : qui avait fini puis a quitté garde sa ligne, comme dans `keepFinished` (`others`, déjà complété). */
export function keepOnBoard(before: readonly LiveBoardPlayer[], after: readonly LiveBoardPlayer[], others: readonly LiveOther[]): readonly LiveBoardPlayer[] {
  const present = new Set(after.map(p => p.pseudo));
  const finished = new Set(others.filter(o => o.done).map(o => o.pseudo));
  return [...after, ...before.filter(p => !present.has(p.pseudo) && finished.has(p.pseudo))];
}

/** Un rond de la ligne « Trouvé en… » ; `more` : combien de joueurs il compte, au lieu d'en montrer un. */
export interface FoundMark extends LivePlayer {
  readonly you: boolean;
  readonly more: number;
}

/** Un palier et ceux qui y ont trouvé (artiste ou titre). */
export interface FoundStep {
  readonly seconds: number;
  readonly you: boolean;
  readonly marks: readonly FoundMark[];
}

/** Au-delà, un palier montre son premier joueur et compte les autres : les colonnes ne se touchent pas. */
const MARKS_PER_STEP = 2;

/** Qui a trouvé à quel palier : soi d'abord, puis les amis. Qui n'a rien trouvé n'y est pas. */
export function foundSteps(durations: readonly number[], own: LiveOther, others: readonly LiveOther[]): readonly FoundStep[] {
  const found = [own, ...others].filter(foundSome).map(p => ({ pseudo: p.pseudo, friend: p.friend, you: p === own, more: 0, seconds: p.listenedSeconds }));
  return durations.map(seconds => {
    const here = found.filter(p => p.seconds === seconds).sort((a, b) => Number(b.you) - Number(a.you) || Number(b.friend) - Number(a.friend));
    const marks = here.length > MARKS_PER_STEP ? [here[0], { pseudo: '', friend: false, you: false, more: here.length - 1 }] : here;
    return { seconds, you: here.some(p => p.you), marks };
  });
}

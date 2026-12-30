import { LIVE_BOARD, LIVE_OTHERS, LIVE_REVEAL } from '../data-access/testing/fake-live-api';
import { BoardLine, foundSteps, keepOnBoard, rankBoard, shortBoard } from './live-board';
import { LiveOther, ownLine } from './live-state';

const name = (line: BoardLine) => (line.you ? 'Toi' : line.pseudo);
const found = (pseudo: string, listenedSeconds: number, more: Partial<LiveOther> = {}): LiveOther =>
  ({ pseudo, friend: false, done: true, artistCorrect: true, titleCorrect: false, score: 100, listenedSeconds, reaction: null, ...more });

describe('live-board', () => {
  it('avant sa réponse : les totaux d\'avant ce morceau, et qui a répondu', () => {
    const lines = rankBoard({ before: 500, answered: false, reveal: null }, LIVE_BOARD, []);
    expect(lines.map(l => [name(l), l.rank, l.total, l.state])).toEqual([['Léa', 1, 700, 'searching'], ['Toi', 2, 500, 'searching'], ['Tom', 3, 0, 'answered']]);
  });

  it('après sa réponse : les points du morceau s\'ajoutent, pour qui a fini', () => {
    const lines = rankBoard({ before: 500, answered: false, reveal: LIVE_REVEAL }, LIVE_BOARD, LIVE_OTHERS);
    expect(lines.map(l => [name(l), l.rank, l.total, l.gain, l.state])).toEqual([['Toi', 1, 1350, 850, 'done'], ['Tom', 2, 1000, 1000, 'done'], ['Léa', 3, 700, 0, 'searching']]);
    expect(lines[1].since).toBe(2);
  });

  it('même place à égalité, soi d\'abord ; aucune place tant que personne n\'a de points', () => {
    const tied = rankBoard({ before: 700, answered: true, reveal: null }, LIVE_BOARD, []);
    expect(tied.map(l => [name(l), l.rank])).toEqual([['Toi', 1], ['Léa', 1], ['Tom', 3]]);
    expect(tied[0].state).toBe('answered');
    const start = rankBoard({ before: 0, answered: false, reveal: null }, LIVE_BOARD.map(p => ({ ...p, points: 0 })), []);
    expect(start.map(l => l.rank)).toEqual([null, null, null]);
  });

  it('au-delà de huit lignes, les inconnus se comptent, soi et ses amis restent', () => {
    const crowd = Array.from({ length: 12 }, (_, i) => ({ pseudo: `J${i}`, friend: i === 11, answered: false, points: 1200 - i, since: 1 }));
    const rows = shortBoard(rankBoard({ before: 1, answered: false, reveal: null }, crowd, []));
    expect(rows.map(r => ('hidden' in r ? r.hidden : name(r))).slice(8)).toEqual([3, 'J11', 'Toi']);
  });

  it('qui avait fini puis a quitté garde sa ligne ; qui cherchait la perd', () => {
    expect(keepOnBoard(LIVE_BOARD, [], LIVE_OTHERS).map(p => p.pseudo)).toEqual(['Tom']);
    expect(keepOnBoard(LIVE_BOARD, LIVE_BOARD, LIVE_OTHERS)).toEqual(LIVE_BOARD);
  });

  it('chacun sur le palier où il a trouvé, soi puis les amis ; à trois, le premier et un nombre ; rien pour qui a manqué ou cherche', () => {
    const others = [found('Max', 1), found('Léa', 1, { friend: true }), found('Zoé', 3), found('Ana', 3, { friend: true }),
      found('Tom', 0.5, { artistCorrect: false }), found('Nico', 0.5, { done: false })];
    const steps = foundSteps([0.5, 1, 3], ownLine(LIVE_REVEAL), others);
    expect(steps.map(s => [s.seconds, s.you, s.marks.map(m => (m.you ? 'Toi' : m.more || m.pseudo))])).toEqual([[0.5, false, []], [1, true, ['Toi', 2]], [3, false, ['Ana', 'Zoé']]]);
  });
});

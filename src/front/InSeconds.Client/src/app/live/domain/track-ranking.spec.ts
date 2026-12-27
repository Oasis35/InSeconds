import { LiveOther } from './live-state';
import { finalStanding, rankTrack, shortRanking } from './track-ranking';

const player = (pseudo: string, score: number, more: Partial<LiveOther> = {}): LiveOther =>
  ({ pseudo, friend: false, done: true, artistCorrect: score > 0, titleCorrect: score > 0, score, listenedSeconds: 1, reaction: null, ...more });

const you = player('', 500);

describe('track-ranking', () => {
  it('classe par points, même place à égalité, qui cherche encore à la fin', () => {
    const ranking = rankTrack(you, [player('Zoé', 0, { done: false }), player('Max', 0), player('Tom', 500, { listenedSeconds: 0.5 }), player('Léa', 1000)]);
    expect(ranking.map(r => [r.you ? 'Toi' : r.player.pseudo, r.rank])).toEqual([['Léa', 1], ['Tom', 2], ['Toi', 2], ['Max', 4], ['Zoé', null]]);
  });

  it('garde les premiers, le joueur et ses amis, et compte les autres là où ils sont', () => {
    const others = [900, 850, 800, 750, 700, 650, 400].map(score => player(`J${score}`, score));
    const lines = shortRanking(rankTrack(you, [...others, player('Tom', 0, { friend: true })]));
    expect(lines.map(l => ('hidden' in l ? l.hidden : l.you ? 'Toi' : l.player.pseudo))).toEqual(['J900', 'J850', 'J800', 'J750', 2, 'Toi', 'J400', 'Tom']);
  });

  it('la place se dit une fois que tous ont fini, et jamais seul', () => {
    expect(finalStanding(rankTrack(you, [player('Léa', 1000), player('Tom', 0)]))).toEqual({ rank: 2, total: 3 });
    expect(finalStanding(rankTrack(you, [player('Léa', 0, { done: false })]))).toBeNull();
    expect(finalStanding(rankTrack(you, []))).toBeNull();
    expect(finalStanding([])).toBeNull();
  });
});

import { GroupAlert, isCollapsed, pendingAlerts, withCollapsed } from './group-alert';

describe('group-alert', () => {
  const alert = (code: string, myScore: number | null = null): GroupAlert =>
    ({ code, title: 'Soirée', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore, myRank: myScore === null ? null : 1 });

  it('ne garde à jouer que les défis sans score', () => {
    expect(pendingAlerts([alert('A'), alert('B', 4200)]).map(a => a.code)).toEqual(['A']);
  });

  it('réduit le bloc quand tous ses défis sont réduits, et le rouvre pour un défi neuf', () => {
    expect(isCollapsed([alert('A')], ['A'])).toBe(true);
    expect(isCollapsed([alert('A'), alert('B')], ['A'])).toBe(false);
    expect(isCollapsed([], ['A'])).toBe(false);
  });

  it('retient les codes réduits sans doublon, au plus 10', () => {
    expect(withCollapsed(['A'], [alert('A'), alert('B')])).toEqual(['A', 'B']);
    const many = Array.from({ length: 12 }, (_, i) => alert(`C${i}`));
    expect(withCollapsed([], many)).toHaveLength(10);
  });
});

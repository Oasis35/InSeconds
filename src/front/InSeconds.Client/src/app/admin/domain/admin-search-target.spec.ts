import { searchTarget } from './admin-search';

describe('searchTarget', () => {
  it('mène chaque résultat à sa page, un morceau avec sa feuille ouverte', () => {
    expect(searchTarget({ kind: 'player', hit: { id: 'p1', pseudo: 'Bob' } })).toEqual({ commands: ['/admin', 'joueurs', 'p1'], queryParams: {} });
    expect(searchTarget({ kind: 'group', hit: { id: 3, name: 'G', memberCount: 1 } })).toEqual({ commands: ['/admin', 'groupes', '3'], queryParams: {} });
    expect(searchTarget({ kind: 'track', hit: { id: 10, artist: 'A', title: 'T' } })).toEqual({ commands: ['/admin', 'catalogue'], queryParams: { morceau: '10' } });
  });
});

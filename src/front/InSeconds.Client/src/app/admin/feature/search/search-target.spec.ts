import { searchTarget } from './search-target';

describe('searchTarget', () => {
  it('mène chaque résultat à sa page, feuille de détail ouverte', () => {
    expect(searchTarget({ kind: 'player', hit: { id: 'p1', pseudo: 'Bob' } })).toEqual({ commands: ['/admin', 'joueurs'], queryParams: { joueur: 'p1' } });
    expect(searchTarget({ kind: 'group', hit: { id: 3, name: 'G', memberCount: 1 } })).toEqual({ commands: ['/admin', 'groupes'], queryParams: { groupe: '3' } });
    expect(searchTarget({ kind: 'track', hit: { id: 10, artist: 'A', title: 'T' } })).toEqual({ commands: ['/admin', 'catalogue'], queryParams: { morceau: '10' } });
  });
});

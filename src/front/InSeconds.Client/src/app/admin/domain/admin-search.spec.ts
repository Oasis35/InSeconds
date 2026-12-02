import { MAX_HITS_PER_TYPE, SearchIndex, findPlayerByPseudo, searchAdmin } from './admin-search';

const index: SearchIndex = {
  players: [{ id: 'p1', pseudo: 'Nicki_Fan' }, { id: 'p2', pseudo: 'Bob' }],
  groups: [{ id: 1, name: 'Les copains', memberCount: 3 }, { id: 2, name: 'Bureau', memberCount: 8 }],
  tracks: [{ id: 10, artist: 'Nicki Minaj', title: 'Starships' }, { id: 11, artist: 'Daft Punk', title: 'One More Time' }],
};

describe('searchAdmin', () => {
  it('cherche les joueurs par pseudo, les groupes par nom et les morceaux par artiste ou titre, sans tenir compte de la casse', () => {
    const results = searchAdmin(index, ' NICKI ');

    expect(results.players.map(p => p.id)).toEqual(['p1']);
    expect(results.tracks.map(t => t.id)).toEqual([10]);
    expect(results.groups).toEqual([]);
    expect(results.total).toBe(2);
  });

  it('piège 28 : « artiste titre » collés retrouvent le morceau', () => {
    expect(searchAdmin(index, 'nicki minaj starships').tracks.map(t => t.id)).toEqual([10]);
  });

  it("une recherche d'un seul caractère ne montre rien", () => {
    expect(searchAdmin(index, 'n').total).toBe(0);
    expect(searchAdmin(index, '   ').total).toBe(0);
  });

  it('plafonne chaque type et compte le reste', () => {
    const many: SearchIndex = { ...index, tracks: Array.from({ length: 8 }, (_, i) => ({ id: i, artist: 'Abba', title: `Titre ${i}` })) };

    const results = searchAdmin(many, 'abba');

    expect(results.tracks).toHaveLength(MAX_HITS_PER_TYPE);
    expect(results.hidden).toBe(3);
  });
});

describe('findPlayerByPseudo', () => {
  it('retrouve un joueur par son pseudo exact, sans tenir compte de la casse', () => {
    expect(findPlayerByPseudo(index.players, 'bob')?.id).toBe('p2');
    expect(findPlayerByPseudo(index.players, 'Bo')).toBeNull();
    expect(findPlayerByPseudo(index.players, ' ')).toBeNull();
  });
});

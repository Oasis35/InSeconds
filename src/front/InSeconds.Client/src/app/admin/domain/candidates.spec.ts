import { candidate } from '../data-access/testing/fake-catalogue-api';
import { candidatesOf, hasIndicatorDetail, isAddable, isExpandable, isVotable, sortCandidates, sourcesWithData, voteCount, voteTotal } from './candidates';

describe('candidats', () => {
  it('trie A, B, C, sans priorité, puis par rang décroissant', () => {
    const sorted = sortCandidates([
      candidate({ id: 1, priority: null, rank: 900 }), candidate({ id: 2, priority: 'B', rank: 10 }),
      candidate({ id: 3, priority: 'A', rank: 5 }), candidate({ id: 4, priority: 'A', rank: 50 }),
    ]);
    expect(sorted.map(c => c.id)).toEqual([4, 3, 2, 1]);
  });

  it('filtre par vue et par priorité', () => {
    const list = [candidate({ id: 1, priority: 'A' }), candidate({ id: 2, isDismissed: true }), candidate({ id: 3 })];
    expect(candidatesOf(list, 'todo', null).map(c => c.id)).toEqual([1, 3]);
    expect(candidatesOf(list, 'dismissed', null).map(c => c.id)).toEqual([2]);
    expect(candidatesOf(list, 'todo', 'none').map(c => c.id)).toEqual([3]);
    expect(candidatesOf(list, 'todo', 'A').map(c => c.id)).toEqual([1]);
  });

  it('filtre par origine, en plus de la vue et de la priorité', () => {
    const list = [
      candidate({ id: 1, source: 'suggestion', priority: 'A' }), candidate({ id: 2, source: 'contributor' }), candidate({ id: 3, source: 'suggestion' }),
    ];
    expect(candidatesOf(list, 'todo', null, 'suggestion').map(c => c.id)).toEqual([1, 3]);
    expect(candidatesOf(list, 'todo', 'A', 'suggestion').map(c => c.id)).toEqual([1]);
    expect(candidatesOf(list, 'todo', null, null).map(c => c.id)).toEqual([1, 2, 3]);
  });

  it('filtre la vue « Au vote » : seulement les candidats au vote, jamais un écarté', () => {
    const list = [candidate({ id: 1, inVote: true }), candidate({ id: 2 }), candidate({ id: 3, inVote: true, isDismissed: true })];
    expect(candidatesOf(list, 'vote', null).map(c => c.id)).toEqual([1]);
    expect(candidatesOf(list, 'todo', null).map(c => c.id)).toEqual([1, 2]);
    expect(voteCount(list)).toBe(1);
  });

  it('ne laisse soumettre au vote que ce qu\'on pourrait ajouter, pas déjà au vote', () => {
    expect(isVotable(candidate())).toBe(true);
    expect(isVotable(candidate({ inVote: true }))).toBe(false);
    expect(isVotable(candidate({ preview: 'missing' }))).toBe(false);
    expect(isVotable(candidate({ isDismissed: true }))).toBe(false);
    expect(isVotable(candidate({ inCatalogue: true }))).toBe(false);
  });

  it('additionne les voix', () => {
    expect(voteTotal({ yes: 5, no: 2, unknown: 1 })).toBe(8);
  });

  describe('sources de données', () => {
    it('range les sources dans l\'ordre Contributeurs, Joueurs, Deezer', () => {
      const full = candidate({ inVote: true, artistFoundPercent: 62, rank: 500_000 });

      expect(sourcesWithData(full, false)).toEqual(['contributors', 'players', 'deezer']);
    });

    it('une source sans donnée n\'a pas de ligne', () => {
      expect(sourcesWithData(candidate({ rank: 500_000 }), false)).toEqual(['deezer']);
      expect(sourcesWithData(candidate({ rank: null, releaseYear: null }), true)).toEqual([]);
    });

    it('un candidat écarté n\'est plus au vote : pas de ligne de vote', () => {
      expect(sourcesWithData(candidate({ inVote: true, isDismissed: true }), true)).not.toContain('contributors');
    });

    it('les playlists ne font exister la ligne Deezer que dépliée, l\'année jamais', () => {
      const bare = candidate({ rank: null, artistFans: null, releaseYear: 1995, playlistCount: 2 });

      expect(sourcesWithData(bare, false)).toEqual([]);
      expect(sourcesWithData(bare, true)).toEqual(['deezer']);
      expect(sourcesWithData({ ...bare, playlistCount: null }, true)).toEqual([]);
    });

    it('un fan à zéro est une donnée, une valeur absente non', () => {
      expect(sourcesWithData(candidate({ rank: null, artistFans: 0, releaseYear: null }), false)).toEqual(['deezer']);
      expect(sourcesWithData(candidate({ rank: null, artistFans: null, releaseYear: null }), false)).toEqual([]);
    });

    it('un candidat proposé hors vote garde sa ligne Contributeurs dépliée, pour lire ses proposants', () => {
      const proposed = candidate({ source: 'contributor', proposalCount: 3, proposedBy: 'Lucas', inVote: false, rank: 10 });

      expect(sourcesWithData(proposed, false)).toEqual(['deezer']);
      expect(sourcesWithData(proposed, true)).toEqual(['contributors', 'deezer']);
    });

    it('a de quoi se déplier dès qu\'une source ou un proposant a quelque chose à dire', () => {
      expect(hasIndicatorDetail(candidate({ rank: null, releaseYear: null }))).toBe(false);
      expect(hasIndicatorDetail(candidate({ rank: null, releaseYear: null, proposalCount: 2 }))).toBe(true);
      expect(hasIndicatorDetail(candidate({ rank: 10 }))).toBe(true);
    });
  });

  it('ne se déplie que s\'il y a un détail au-delà des fans et de l\'année (le rang, lui, ne se lit que dans le détail)', () => {
    const base = { rank: null, artistFans: 5, releaseYear: 1995, playlistCount: null, artistFoundPercent: null, proposalCount: 0, inVote: false };

    expect(isExpandable(candidate(base))).toBe(false);
    expect(isExpandable(candidate({ ...base, rank: 10 }))).toBe(true);
    expect(isExpandable(candidate({ ...base, playlistCount: 2 }))).toBe(true);
    expect(isExpandable(candidate({ ...base, artistFoundPercent: 62 }))).toBe(true);
    expect(isExpandable(candidate({ ...base, proposalCount: 2 }))).toBe(true);
    expect(isExpandable(candidate({ ...base, inVote: true }))).toBe(true);
  });

  it('ne laisse cocher que ce qui est lu, écoutable, pas au pool ni en cours d’ajout', () => {
    expect(isAddable(candidate())).toBe(true);
    expect(isAddable(candidate({ status: 'pending' }))).toBe(false);
    expect(isAddable(candidate({ preview: 'missing' }))).toBe(false);
    expect(isAddable(candidate({ inCatalogue: true }))).toBe(false);
    expect(isAddable(candidate({ isAdding: true }))).toBe(false);
  });
});

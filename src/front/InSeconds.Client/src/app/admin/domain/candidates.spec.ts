import { candidate } from '../data-access/testing/fake-catalogue-api';
import { candidatesOf, isAddable, sortCandidates } from './candidates';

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

  it('ne laisse cocher que ce qui est lu, écoutable, pas au pool ni en cours d’ajout', () => {
    expect(isAddable(candidate())).toBe(true);
    expect(isAddable(candidate({ status: 'pending' }))).toBe(false);
    expect(isAddable(candidate({ preview: 'missing' }))).toBe(false);
    expect(isAddable(candidate({ inCatalogue: true }))).toBe(false);
    expect(isAddable(candidate({ isAdding: true }))).toBe(false);
  });
});

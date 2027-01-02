import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { LastRank } from './last-rank';

describe('LastRank', () => {
  function create(stored?: string) {
    const storage = new MemoryStoragePort();
    if (stored !== undefined) storage.set('inseconds.groupRanks', stored);
    TestBed.configureTestingModule({ providers: [{ provide: StoragePort, useValue: storage }] });
    return { ranks: TestBed.inject(LastRank), storage };
  }

  it('compte les places gagnées depuis la dernière visite, groupe par groupe', () => {
    const { ranks } = create();
    expect(ranks.takeGain(4, 3)).toBe(0);
    expect(ranks.takeGain(7, 5)).toBe(0);
    expect(ranks.takeGain(4, 1)).toBe(2);
    expect(ranks.takeGain(4, 1)).toBe(0);
    expect(ranks.takeGain(4, 2)).toBe(0);
    expect(ranks.takeGain(7, 4)).toBe(1);
  });

  it('oubliées, les places repartent de la prochaine visite', () => {
    const { ranks } = create();
    ranks.takeGain(4, 5);
    ranks.clear();
    expect(ranks.takeGain(4, 2)).toBe(0);
  });

  it('ne garde que des numéros, pour dix groupes au plus', () => {
    const { ranks, storage } = create();
    for (let id = 1; id <= 12; id++) ranks.takeGain(id, 2);
    const kept = JSON.parse(storage.get('inseconds.groupRanks')!) as number[][];
    expect(kept).toHaveLength(10);
    expect(kept[0]).toEqual([12, 2]);
  });

  it.each(['n\'importe quoi', '{"4":1}', '[["4",1],[4],[4,-1]]'])('une valeur illisible (%s) compte pour une première visite', stored => {
    expect(create(stored).ranks.takeGain(4, 1)).toBe(0);
  });
});

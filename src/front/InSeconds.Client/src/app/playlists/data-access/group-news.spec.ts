import { TestBed } from '@angular/core/testing';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { GroupAlert } from '../domain/group-alert';
import { GROUP_SEEN_KEY, GroupNews } from './group-news';

describe('GroupNews', () => {
  const alert = (extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code: 'S', title: 'Soirée', creatorPseudo: 'Alice', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore: 3000, myRank: 1,
    groupId: 1, isMine: true, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
  });

  function service(initial?: string) {
    const storage = new MemoryStoragePort();
    if (initial) storage.set(GROUP_SEEN_KEY, initial);
    TestBed.configureTestingModule({ providers: [{ provide: StoragePort, useValue: storage }] });
    return { news: TestBed.inject(GroupNews), storage };
  }

  it('note l\'état d\'un défi vu pour la première fois et le retient dans le navigateur', () => {
    const { news, storage } = service();
    news.sync([alert()]);

    expect(news.seen()).toEqual({ 'S:1': { played: 2, ended: false } });
    expect(JSON.parse(storage.get(GROUP_SEEN_KEY)!)).toEqual({ 'S:1': { played: 2, ended: false } });
  });

  it('une relecture ne remplace pas ce qui était vu : le neuf reste jusqu\'à l\'ouverture de l\'onglet', () => {
    const { news } = service();
    news.sync([alert()]);
    news.sync([alert({ playedCount: 4 })]);
    expect(news.seen()['S:1'].played).toBe(2);

    news.markSeen([alert({ playedCount: 4 })]);
    expect(news.seen()['S:1'].played).toBe(4);
  });

  it('relit ce que le navigateur retenait', () => {
    const { news } = service(JSON.stringify({ 'S:1': { played: 1, ended: true } }));
    expect(news.seen()).toEqual({ 'S:1': { played: 1, ended: true } });
  });
});

import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { SessionStore } from '../../core/session/session.store';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { DailyApi } from './daily.api';
import { GROUP_WEEK_SEEN_KEY, GroupWeekNews } from './group-week-news';

describe('GroupWeekNews', () => {
  const week = { weekStart: '2027-01-11', groups: [{ group: 'Les potes', winners: ['Léa'], tied: false, rank: 2 }] };

  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-18T12:00:00Z') }));
  afterEach(() => vi.useRealTimers());

  function create(linked: boolean) {
    const storage = new MemoryStoragePort();
    const groupWeek = vi.spyOn(DailyApi.prototype, 'groupWeek').mockResolvedValue(week);
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: StoragePort, useValue: storage }, { provide: SessionStore, useValue: { isLinked: () => linked } }],
    });
    return { news: TestBed.inject(GroupWeekNews), storage, groupWeek };
  }

  it('un compte : la semaine est lue, pas lue jusqu\'à son ouverture', async () => {
    const { news, storage } = create(true);
    TestBed.tick();
    await vi.waitFor(() => expect(news.week()).toEqual(week));
    expect(news.unread()).toBe(true);

    news.markRead();

    expect(news.unread()).toBe(false);
    expect(storage.get(GROUP_WEEK_SEEN_KEY)).toBe('2027-01-11');
  });

  it('à partir du jeudi, elle ne fait plus signe', async () => {
    vi.setSystemTime(new Date('2027-01-21T08:00:00Z'));
    const { news } = create(true);
    TestBed.tick();
    await vi.waitFor(() => expect(news.week()).toEqual(week));

    expect(news.unread()).toBe(false);
  });

  it('un invité : rien n\'est demandé', () => {
    const { news, groupWeek } = create(false);
    TestBed.tick();

    expect(groupWeek).not.toHaveBeenCalled();
    expect(news.week()).toBeNull();
    expect(news.unread()).toBe(false);
  });
});

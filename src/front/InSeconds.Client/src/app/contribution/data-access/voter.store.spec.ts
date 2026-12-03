import { TestBed } from '@angular/core/testing';
import { FakeContributionApi, VOTE_A, provideFakeContributionApi } from './testing/fake-contribution-api';
import { UNDO_WINDOW_MS, VoterStore } from './voter.store';

describe('VoterStore', () => {
  let api: FakeContributionApi;

  beforeEach(() => {
    api = new FakeContributionApi();
    TestBed.configureTestingModule({ providers: [provideFakeContributionApi(api), VoterStore] });
  });

  afterEach(() => vi.useRealTimers());

  it('« Annuler » n\'est offert que quelques secondes après la voix', async () => {
    vi.useFakeTimers();
    const store = TestBed.inject(VoterStore);
    await store.load();

    await store.vote(VOTE_A, 'yes');
    expect(store.undoId()).toBe(VOTE_A.candidateId);

    vi.advanceTimersByTime(UNDO_WINDOW_MS + 1);
    expect(store.undoId()).toBeNull();
  });

  it('une seconde voix pendant l\'envoi de la première ne part pas', async () => {
    const store = TestBed.inject(VoterStore);
    await store.load();

    await Promise.all([store.vote(VOTE_A, 'yes'), store.vote(VOTE_A, 'no')]);

    expect(api.calls.filter(call => call.startsWith('castVote'))).toEqual([`castVote:${VOTE_A.candidateId}:yes`]);
  });
});

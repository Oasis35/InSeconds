import { TestBed } from '@angular/core/testing';
import { FakeContributionApi, VOTE_A, VOTE_B, VOTE_C, apiProblem, provideFakeContributionApi } from './testing/fake-contribution-api';
import { VoteCountService } from './vote-count.service';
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

  it('le chargement tient le nombre à voter, un échec se dit', async () => {
    const store = TestBed.inject(VoterStore);
    await store.load();
    expect(TestBed.inject(VoteCountService).toVote()).toBe(3);

    api.listError = apiProblem(500, 'common.internal_error');
    await store.load();
    expect(store.loadError()?.code).toBe('common.internal_error');
  });

  it('un 404 au vote retire le morceau sans erreur ; un autre échec garde la carte et se dit', async () => {
    const store = TestBed.inject(VoterStore);
    await store.load();

    api.castError = apiProblem(500, 'common.internal_error');
    await store.vote(VOTE_A, 'yes');
    expect(store.voteError()?.code).toBe('common.internal_error');
    expect(store.tracks()).toHaveLength(3);

    api.castError = apiProblem(404, 'catalogue.candidate_not_found');
    await store.vote(VOTE_A, 'yes');
    expect(store.voteError()).toBeNull();
    expect(store.tracks().map(track => track.candidateId)).not.toContain(VOTE_A.candidateId);
  });

  it('un 404 sur l\'extrait retire le morceau, un autre échec le laisse', async () => {
    const store = TestBed.inject(VoterStore);
    await store.load();

    api.previewError = apiProblem(503, 'catalogue.deezer_unavailable');
    expect(await store.previewUrlOf(VOTE_A)).toBeNull();
    expect(store.tracks()).toHaveLength(3);

    api.previewError = apiProblem(404, 'catalogue.candidate_not_found');
    expect(await store.previewUrlOf(VOTE_B)).toBeNull();
    expect(store.goneTitle()).toBe(VOTE_B.title);
    expect(store.tracks().map(track => track.candidateId)).not.toContain(VOTE_B.candidateId);
  });

  it('« n\'est plus à voter » s\'efface à la voix suivante et quand on rouvre un morceau', async () => {
    const store = TestBed.inject(VoterStore);
    await store.load();
    api.previewError = apiProblem(404, 'catalogue.candidate_not_found');

    await store.previewUrlOf(VOTE_A);
    await store.vote(VOTE_B, 'yes');
    expect(store.goneTitle()).toBeNull();

    await store.previewUrlOf(VOTE_C);
    expect(store.goneTitle()).toBe(VOTE_C.title);
    store.edit(VOTE_B.candidateId);
    expect(store.goneTitle()).toBeNull();
  });

  it('un morceau retiré pendant l\'envoi de sa voix n\'offre pas « Annuler »', async () => {
    const store = TestBed.inject(VoterStore);
    await store.load();
    let send!: () => void;
    api.castVote = () => new Promise<void>(resolve => { send = resolve; });
    api.previewError = apiProblem(404, 'catalogue.candidate_not_found');

    const voting = store.vote(VOTE_A, 'yes');
    await store.previewUrlOf(VOTE_A);
    send();
    await voting;

    expect(store.undoId()).toBeNull();
    expect(store.current()?.candidateId).toBe(VOTE_B.candidateId);
  });
});

import { TestBed } from '@angular/core/testing';
import { Candidate } from '../domain/candidates';
import { AdminCounts } from './admin-counts';
import { CANDIDATES_MAX_IDLE_POLLS, CANDIDATES_POLL_MS, CandidatesStore } from './candidates.store';
import { FakeCatalogueApi, candidate, fakeCatalogueApi, problem, provideCatalogueApiFake } from './testing/fake-catalogue-api';

describe('CandidatesStore', () => {
  const a = candidate({ id: 1, priority: 'A', rank: 900 });
  const b = candidate({ id: 2, priority: 'B' });
  const missing = candidate({ id: 3, preview: 'missing' });
  const dismissed = candidate({ id: 4, isDismissed: true });

  let api: FakeCatalogueApi;
  let store: InstanceType<typeof CandidatesStore>;

  async function setup(list: Candidate[] = [a, b, missing, dismissed], overrides: Partial<FakeCatalogueApi> = {}) {
    api = fakeCatalogueApi({ listCandidates: vi.fn(async () => list), ...overrides });
    TestBed.configureTestingModule({ providers: [CandidatesStore, provideCatalogueApiFake(api)] });
    store = TestBed.inject(CandidatesStore);
    await store.load();
  }

  afterEach(() => vi.useRealTimers());

  it('lit la liste, montre les candidats à traiter par priorité et compte ceux de l\'onglet', async () => {
    await setup();

    expect(store.shown().map(c => c.id)).toEqual([1, 2, 3]);
    expect(store.todoCount()).toBe(3);
    expect(store.dismissedCount()).toBe(1);
    expect(TestBed.inject(AdminCounts).candidates()).toBe(3);
  });

  it('montre les écartés dans leur vue et filtre par priorité', async () => {
    await setup();

    store.setView('dismissed');
    expect(store.shown().map(c => c.id)).toEqual([4]);
    store.setView('todo');
    store.setPriority('none');
    expect(store.shown().map(c => c.id)).toEqual([3]);
  });

  it('ne laisse ajouter que les candidats cochés qui le peuvent', async () => {
    await setup();

    store.toggleSelection(1);
    store.toggleSelection(3);
    expect(store.addableSelectedIds()).toEqual([1]);
    store.toggleSelection(3);
    expect(store.selectedIds()).toEqual([1]);
  });

  describe('vote', () => {
    const voted = candidate({ id: 5, inVote: true, votes: { yes: 2, no: 1, unknown: 0 } });

    it('compte les candidats au vote et ne les montre que dans leur vue (ils restent à traiter)', async () => {
      await setup([a, b, voted, dismissed]);

      expect(store.voteCount()).toBe(1);
      store.setView('vote');
      expect(store.shown().map(c => c.id)).toEqual([5]);
      store.setView('todo');
      expect(store.shown().map(c => c.id)).toEqual([1, 2, 5]);
    });

    it('soumet au vote les cochés qui le peuvent, vide la sélection, relit et dit le résultat', async () => {
      await setup([a, b, missing, voted]);
      api.submitCandidatesToVote.mockResolvedValue({ changed: 1, skipped: 1 });
      [1, 3, 5].forEach(id => store.toggleSelection(id));
      expect(store.votableSelectedIds()).toEqual([1]);

      const error = await store.voteSelected();

      expect(error).toBeNull();
      expect(api.submitCandidatesToVote).toHaveBeenCalledWith([1], true);
      expect(store.lastVote()).toEqual({ changed: 1, skipped: 1, open: true });
      expect(store.selectedIds()).toEqual([]);
      expect(api.listCandidates).toHaveBeenCalledTimes(2);
    });

    it('retire du vote les cochés qui y sont', async () => {
      await setup([a, voted]);
      store.toggleSelection(1);
      store.toggleSelection(5);
      expect(store.withdrawableSelectedIds()).toEqual([5]);

      await store.withdrawSelected();

      expect(api.submitCandidatesToVote).toHaveBeenCalledWith([5], false);
      expect(store.lastVote()?.open).toBe(false);
    });

    it('agit sur une seule ligne sans toucher aux autres cases', async () => {
      await setup([a, b, voted]);
      store.toggleSelection(2);

      await store.voteOne(1);
      expect(api.submitCandidatesToVote).toHaveBeenLastCalledWith([1], true);
      expect(store.selectedIds()).toEqual([2]);

      await store.withdrawOne(5);
      expect(api.submitCandidatesToVote).toHaveBeenLastCalledWith([5], false);
    });

    it('rend l\'erreur du serveur et relit quand même', async () => {
      await setup([a], { submitCandidatesToVote: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });

      const error = await store.voteOne(1);

      expect(error?.code).toBe('common.unavailable');
      expect(api.listCandidates).toHaveBeenCalledTimes(2);
    });
  });

  it('coche tout ce qui est ajoutable dans la vue, puis décoche', async () => {
    await setup();

    store.toggleAllShown();
    expect(store.selectedIds()).toEqual([1, 2]);
    store.toggleAllShown();
    expect(store.selectedIds()).toEqual([]);
  });

  it('ajoute la sélection au pool : seulement les ajoutables, puis vide la sélection', async () => {
    await setup();
    store.toggleSelection(1);
    store.toggleSelection(3);

    await store.addSelected();

    expect(api.addCandidates).toHaveBeenCalledWith([1]);
    expect(store.lastAdd()).toEqual({ queued: 1, skipped: 0 });
    expect(store.selectedIds()).toEqual([]);
  });

  it('écarte la sélection, puis la remet', async () => {
    await setup();
    store.toggleSelection(2);
    await store.dismissSelected();
    expect(api.dismissCandidates).toHaveBeenCalledWith([2], true);

    store.setView('dismissed');
    store.toggleSelection(4);
    await store.restoreSelected();
    expect(api.dismissCandidates).toHaveBeenLastCalledWith([4], false);
  });

  it('agit sur un seul candidat sans toucher aux autres cases cochées', async () => {
    await setup();
    store.toggleSelection(1);
    store.toggleSelection(2);

    await store.addOne(1);
    expect(api.addCandidates).toHaveBeenCalledWith([1]);
    expect(store.selectedIds()).toEqual([2]);

    await store.dismissOne(2);
    expect(api.dismissCandidates).toHaveBeenCalledWith([2], true);
    expect(store.selectedIds()).toEqual([]);

    await store.restoreOne(4);
    expect(api.dismissCandidates).toHaveBeenLastCalledWith([4], false);
    expect(api.listCandidates).toHaveBeenCalledTimes(4);
  });

  it('rend l\'erreur d\'une action et relit quand même la liste', async () => {
    await setup([a], { addCandidates: vi.fn(() => Promise.reject(problem(422, 'catalogue.candidate_preview_missing'))) });
    store.toggleSelection(1);

    const error = await store.addSelected();

    expect(error?.code).toBe('catalogue.candidate_preview_missing');
    expect(api.listCandidates).toHaveBeenCalledTimes(2);
    expect(store.busy()).toBe(false);
  });

  it('relit la liste tant que des candidats attendent leur lecture, puis s\'arrête', async () => {
    vi.useFakeTimers();
    const lists = [[candidate({ id: 1, status: 'pending', preview: 'unknown' })], [candidate({ id: 1 })]];
    await setup([], { listCandidates: vi.fn(async () => lists.shift() ?? [candidate({ id: 1 })]) });
    expect(store.pendingCount()).toBe(1);

    await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS);
    expect(store.pendingCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * 3);
    expect(api.listCandidates).toHaveBeenCalledTimes(2);
  });

  it('arrête le sondage quand rien n\'avance (Deezer ne répond pas)', async () => {
    vi.useFakeTimers();
    await setup([], { listCandidates: vi.fn(async () => [candidate({ id: 1, status: 'pending', preview: 'unknown' })]) });

    await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_MAX_IDLE_POLLS + 5));

    expect(api.listCandidates).toHaveBeenCalledTimes(CANDIDATES_MAX_IDLE_POLLS + 1);
  });

  it('ne sonde pas pour un candidat écarté encore à lire', async () => {
    await setup([candidate({ id: 1, status: 'pending', preview: 'unknown', isDismissed: true })]);

    expect(store.pendingCount()).toBe(0);
  });

  it('retient l\'erreur de lecture de la liste', async () => {
    await setup([], { listCandidates: vi.fn(() => Promise.reject(problem(500, 'common.server_error'))) });

    expect(store.error()?.code).toBe('common.server_error');
  });

  it('demande une adresse d\'extrait neuve', async () => {
    await setup();

    expect(await store.previewUrl(1)).toBe('https://preview/candidate.mp3');
    expect(api.candidatePreviewUrl).toHaveBeenCalledWith(1);
  });
});

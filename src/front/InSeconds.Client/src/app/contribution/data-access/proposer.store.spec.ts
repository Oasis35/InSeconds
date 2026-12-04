import { TestBed } from '@angular/core/testing';
import { PREVIEW_URL_MAX_AGE_MS } from '../domain/contrib-track';
import { ProposerStore, SEARCH_DEBOUNCE_MS } from './proposer.store';
import { FakeContributionApi, apiProblem, LOLITA, MARRE, provideFakeContributionApi } from './testing/fake-contribution-api';

describe('ProposerStore', () => {
  let api: FakeContributionApi;
  let store: InstanceType<typeof ProposerStore>;

  beforeEach(() => {
    vi.useFakeTimers();
    api = new FakeContributionApi();
    TestBed.configureTestingModule({ providers: [ProposerStore, ...provideFakeContributionApi(api)] });
    store = TestBed.inject(ProposerStore);
  });
  afterEach(() => vi.useRealTimers());

  const settleSearch = async () => {
    await vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_MS);
  };

  it("lit l'interrupteur des propositions : inconnu au départ, fermé ou ouvert ensuite, ouvert si la réponse échoue", async () => {
    expect(store.open()).toBeNull();
    api.proposalsOpenValue = false;
    await store.loadStatus();
    expect(store.open()).toBe(false);

    api.proposalsOpenValue = true;
    await store.loadStatus();
    expect(store.open()).toBe(true);

  });

  it("statut illisible : les propositions restent ouvertes", async () => {
    api.statusError = apiProblem(503, 'x');
    await store.loadStatus();
    expect(store.open()).toBe(true);
  });

  it('cherche 300 ms après la dernière frappe, une seule fois', async () => {
    store.setQuery('al');
    store.setQuery('ali');
    store.setQuery('aliz');
    expect(store.searching()).toBe(true);
    expect(api.calls).toEqual([]);

    await settleSearch();

    expect(api.calls).toEqual(['search:aliz']);
    expect(store.results()).toEqual([LOLITA, MARRE]);
    expect(store.searching()).toBe(false);
  });

  it("n'interroge pas Deezer sous deux caractères et vide les résultats", async () => {
    store.setQuery('alizée');
    await settleSearch();
    expect(store.results()).toHaveLength(2);

    store.setQuery('a');
    await settleSearch();

    expect(api.calls).toEqual(['search:alizée']);
    expect(store.results()).toEqual([]);
    expect(store.searching()).toBe(false);
  });

  it("ignore la réponse d'une recherche périmée", async () => {
    let release!: (value: typeof api.results) => void;
    const slow = new Promise<typeof api.results>(resolve => (release = resolve));
    vi.spyOn(api, 'search').mockImplementationOnce(() => slow);
    store.setQuery('ancienne');
    await settleSearch();

    store.setQuery('récente');
    await settleSearch();
    release([{ ...LOLITA, title: 'périmé' }]);
    await vi.advanceTimersByTimeAsync(0);

    expect(store.results()).toEqual([LOLITA, MARRE]);
  });

  it('une panne de Deezer se dit, et « Réessayer » relance la recherche', async () => {
    api.searchError = apiProblem(503, 'catalogue.deezer_unavailable');
    store.setQuery('alizée');
    await settleSearch();

    expect(store.searchError()?.code).toBe('catalogue.deezer_unavailable');
    expect(store.results()).toEqual([]);

    api.searchError = null;
    store.retry();
    await vi.advanceTimersByTimeAsync(0);

    expect(store.searchError()).toBeNull();
    expect(store.results()).toEqual([LOLITA, MARRE]);
  });

  it('« Proposer » passe la ligne à « reçu », et un second clic ne repart pas', async () => {
    await store.propose(LOLITA);
    await store.propose(LOLITA);

    expect(store.statuses()[LOLITA.deezerTrackId]).toBe('received');
    expect(api.calls).toEqual([`propose:${LOLITA.deezerTrackId}`, 'listProposals']);
  });

  it("un refus laisse la ligne proposable et garde son code pour l'afficher", async () => {
    api.proposeError = apiProblem(429, 'common.too_many_requests');
    await store.propose(MARRE);

    expect(store.statuses()[MARRE.deezerTrackId]).toBe('error');
    expect(store.errors()[MARRE.deezerTrackId]?.code).toBe('common.too_many_requests');

    api.proposeError = null;
    await store.propose(MARRE);

    expect(store.statuses()[MARRE.deezerTrackId]).toBe('received');
    expect(store.errors()[MARRE.deezerTrackId]).toBeUndefined();
  });

  describe("l'adresse d'extrait (piège 14)", () => {
    it("garde celle de la recherche tant qu'elle est fraîche", async () => {
      store.setQuery('alizée');
      await settleSearch();

      expect(await store.previewUrlOf(LOLITA)).toBe(LOLITA.previewUrl);
      expect(api.calls).toEqual(['search:alizée']);
    });

    it('en redemande une par une nouvelle recherche quand elle a plus de 10 minutes', async () => {
      store.setQuery('alizée');
      await settleSearch();
      api.results = [{ ...LOLITA, previewUrl: 'https://cdn.example/11-frais.mp3' }, MARRE];
      await vi.advanceTimersByTimeAsync(PREVIEW_URL_MAX_AGE_MS + 1);

      expect(await store.previewUrlOf(LOLITA)).toBe('https://cdn.example/11-frais.mp3');
      expect(api.calls).toEqual(['search:alizée', 'search:alizée']);
    });

    it("rend null quand Deezer ne redonne plus le morceau ou ne répond pas", async () => {
      store.setQuery('alizée');
      await settleSearch();
      await vi.advanceTimersByTimeAsync(PREVIEW_URL_MAX_AGE_MS + 1);
      api.results = [MARRE];
      expect(await store.previewUrlOf(LOLITA)).toBeNull();

      await vi.advanceTimersByTimeAsync(PREVIEW_URL_MAX_AGE_MS + 1);
      api.searchError = apiProblem(503, 'catalogue.deezer_unavailable');
      expect(await store.previewUrlOf(MARRE)).toBeNull();
      // La panne n'a ni vidé la liste ni posé d'erreur : seul l'extrait ne se joue pas.
      expect(store.results()).toEqual([LOLITA, MARRE]);
      expect(store.searchError()).toBeNull();
    });
  });

  it("lit ses envois ; une erreur de lecture se garde sans vider la liste", async () => {
    api.proposals = [{ deezerTrackId: 1, artist: 'A', title: 'T', proposedAt: new Date() }];
    await store.loadProposals();
    expect(store.proposals()).toHaveLength(1);

    api.proposalsError = apiProblem(500, 'server.error');
    await store.loadProposals();
    expect(store.proposals()).toHaveLength(1);
    expect(store.proposalsError()).not.toBeNull();
  });

  it("un morceau déjà envoyé arrive coché dans la recherche", async () => {
    api.results = [{ ...LOLITA, alreadyProposed: true }, MARRE];
    store.setQuery('alizee');
    await settleSearch();

    expect(store.statuses()[LOLITA.deezerTrackId]).toBe('received');
    expect(store.statuses()[MARRE.deezerTrackId]).toBeUndefined();
  });

  it("proposer relit ses envois ; annuler retire la ligne et rend le morceau proposable", async () => {
    store.setQuery('alizee');
    await settleSearch();
    await store.propose(LOLITA);
    api.proposals = [{ deezerTrackId: LOLITA.deezerTrackId, artist: LOLITA.artist, title: LOLITA.title, proposedAt: new Date() }];
    await store.loadProposals();

    await store.withdraw(LOLITA.deezerTrackId);

    expect(store.proposals()).toEqual([]);
    expect(store.statuses()[LOLITA.deezerTrackId]).toBeUndefined();
    expect(store.results()[0].alreadyProposed).toBe(false);
  });

  it("annulation en échec : la ligne reste et l'erreur se dit", async () => {
    api.proposals = [{ deezerTrackId: 1, artist: 'A', title: 'T', proposedAt: new Date() }];
    await store.loadProposals();
    api.withdrawError = apiProblem(500, 'server.error');

    await store.withdraw(1);

    expect(store.proposals()).toHaveLength(1);
    expect(store.withdrawError()).not.toBeNull();
  });

  it("extrait d'un envoi : null si l'adresse ne vient pas", async () => {
    expect(await store.proposalPreviewUrlOf(1)).toBe('https://cdn.example/sent-1.mp3');
    api.proposalPreviewError = apiProblem(503, 'catalogue.deezer_unavailable');
    expect(await store.proposalPreviewUrlOf(1)).toBeNull();
  });
});

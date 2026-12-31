import { TestBed } from '@angular/core/testing';
import { Candidate } from '../domain/candidates';
import { AdminCounts } from './admin-counts';
import { CANDIDATES_FANS_GRACE_POLLS, CANDIDATES_MAX_IDLE_POLLS, CANDIDATES_POLL_MS, CANDIDATES_VIDEOS_GRACE_POLLS, CandidatesStore } from './candidates.store';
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
    const lists = [[candidate({ id: 1, status: 'pending', preview: 'unknown' })], [candidate({ id: 1, artistFans: 1_200_000 })]];
    await setup([], { listCandidates: vi.fn(async () => lists.shift() ?? [candidate({ id: 1, artistFans: 1_200_000 })]) });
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

  describe('fans de l\'artiste', () => {
    it('relit encore quelques fois une fois la lecture finie, le temps que les fans arrivent, puis s\'arrête', async () => {
      vi.useFakeTimers();
      const lists = [
        [candidate({ id: 1, status: 'pending', preview: 'unknown', artistFans: null })],
        [candidate({ id: 1, artistFans: null })],
      ];
      await setup([], { listCandidates: vi.fn(async () => lists.shift() ?? [candidate({ id: 1, artistFans: null })]) });
      api.listCandidates.mockClear();

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_FANS_GRACE_POLLS + 10));

      // La lecture finie (2e liste), puis le délai de grâce : pas plus.
      expect(api.listCandidates).toHaveBeenCalledTimes(CANDIDATES_FANS_GRACE_POLLS + 1);
    });

    it('s\'arrête dès que les fans sont arrivés', async () => {
      vi.useFakeTimers();
      const lists = [
        [candidate({ id: 1, status: 'pending', preview: 'unknown' })],
        [candidate({ id: 1, artistFans: null })],
        [candidate({ id: 1, artistFans: 4_100_000 })],
      ];
      await setup([], { listCandidates: vi.fn(async () => lists.shift() ?? [candidate({ id: 1, artistFans: 4_100_000 })]) });
      api.listCandidates.mockClear();

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * 10);

      expect(api.listCandidates).toHaveBeenCalledTimes(2);
      expect(store.shown()[0].artistFans).toBe(4_100_000);
    });

    it('à l\'ouverture, un candidat lu sans fans ne fait sonder que le court délai de grâce (ses fans peuvent être en route)', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, artistFans: null })]);
      api.listCandidates.mockClear();

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_FANS_GRACE_POLLS + 10));

      expect(api.listCandidates).toHaveBeenCalledTimes(CANDIDATES_FANS_GRACE_POLLS);
    });

    it('ne sonde rien quand tous les candidats ont leurs fans', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, artistFans: 1_200_000 })]);
      api.listCandidates.mockClear();

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * 10);

      expect(api.listCandidates).not.toHaveBeenCalled();
    });
  });

  describe('tri', () => {
    it('garde l\'ordre de l\'écran (priorité, puis rang) par défaut, sans demander de tri au serveur', async () => {
      await setup();

      expect(store.sort()).toBe('default');
      expect(api.listCandidates).toHaveBeenLastCalledWith('default');
      expect(store.shown().map(c => c.id)).toEqual([1, 2, 3]);
    });

    it('relit la liste triée par le serveur et la garde dans son ordre', async () => {
      await setup([a, b, missing, dismissed]);
      api.listCandidates.mockResolvedValue([missing, b, a, dismissed]);

      await store.setSort('fans');

      expect(api.listCandidates).toHaveBeenLastCalledWith('fans');
      expect(store.sort()).toBe('fans');
      expect(store.shown().map(c => c.id)).toEqual([3, 2, 1]);
    });

    it('compte un tri autre que le défaut dans les filtres posés', async () => {
      await setup();
      expect(store.activeFilterCount()).toBe(0);

      await store.setSort('rate');
      expect(store.activeFilterCount()).toBe(1);

      store.setSource('manual');
      expect(store.activeFilterCount()).toBe(2);

      await store.setSort('default');
      expect(store.activeFilterCount()).toBe(1);
    });

    it('garde la sélection en changeant de tri', async () => {
      await setup();
      store.toggleSelection(1);

      await store.setSort('rank');

      expect(store.selectedIds()).toEqual([1]);
    });

    it('relit avec le même tri à chaque sondage', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, status: 'pending', preview: 'unknown' })]);
      await store.setSort('added');
      api.listCandidates.mockClear();

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS);

      expect(api.listCandidates).toHaveBeenCalledWith('added');
    });
  });

  it('demande une adresse d\'extrait neuve', async () => {
    await setup();

    expect(await store.previewUrl(1)).toBe('https://preview/candidate.mp3');
    expect(api.candidatePreviewUrl).toHaveBeenCalledWith(1);
  });

  describe('vidéos YouTube', () => {
    const detail = (videoId: string) => ({
      videoId, title: 'Clip', channel: 'Chaîne', views: 1000, durationSeconds: 200, embeddable: true, readAt: new Date('2026-12-10T14:05:00Z'), stale: false,
    });
    const videos = { configured: true, unavailable: false, items: [{ candidateId: 1, video: detail('abc') }] };

    it('lit la liste d\'abord, puis les vidéos : la liste ne les attend pas', async () => {
      const order: string[] = [];
      let release: (value: typeof videos) => void = () => undefined;
      await setup([a], {
        listCandidates: vi.fn(async () => { order.push('liste'); return [a]; }),
        listVideos: vi.fn(() => { order.push('vidéos'); return new Promise<typeof videos>(resolve => { release = resolve; }); }),
      });

      expect(store.isFulfilled()).toBe(true);
      expect(order).toEqual(['liste', 'vidéos']);
      expect(store.videosConfigured()).toBe(false);
      release(videos);
      await vi.waitFor(() => expect(store.videosConfigured()).toBe(true));
      expect(store.videoDetails().get(1)?.videoId).toBe('abc');
    });

    it('garde le drapeau « vidéos indisponibles » quand le serveur le dit', async () => {
      await setup([a], { listVideos: vi.fn(async () => ({ configured: true, unavailable: true, items: [] })) });
      await vi.waitFor(() => expect(store.videosUnavailable()).toBe(true));
      expect(store.videoDetails().size).toBe(0);
    });

    it('garde YouTube visible quand la réponse 200 dit configuré et indisponible (pastilles par l\'état du candidat, détails absents)', async () => {
      await setup([candidate({ id: 1, youtubeVideoId: 'abc', youtubeState: 'found' })], {
        listVideos: vi.fn(async () => ({ configured: true, unavailable: true, items: [] })),
      });
      await vi.waitFor(() => expect(store.videosUnavailable()).toBe(true));

      expect(store.videosConfigured()).toBe(true);
      expect(store.videoDetails().size).toBe(0);
    });

    it('cache YouTube quand la première lecture échoue (erreur levée), sans vider la liste, puis le montre dès qu\'une relecture réussit', async () => {
      vi.useFakeTimers();
      await setup([a], { listVideos: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });
      await vi.advanceTimersByTimeAsync(0);

      expect(store.videosConfigured()).toBe(false);
      expect(store.videosUnavailable()).toBe(true);
      expect(store.shown().map(c => c.id)).toEqual([1]);
      expect(store.error()).toBeNull();

      api.listVideos.mockResolvedValue(videos);
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS + 10);

      expect(store.videosConfigured()).toBe(true);
      expect(store.videosUnavailable()).toBe(false);
      expect(store.videoDetails().get(1)?.videoId).toBe('abc');
    });

    it('réessaie une première lecture en échec même quand la liste est au calme (fans connus, rien à lire)', async () => {
      vi.useFakeTimers();
      const calm = candidate({ id: 1, artistFans: 1000 });
      await setup([calm], { listVideos: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });
      await vi.advanceTimersByTimeAsync(0);
      expect(store.videosConfigured()).toBe(false);

      api.listVideos.mockResolvedValue(videos);
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS + 10);

      expect(store.videosConfigured()).toBe(true);
    });

    it('borne les réessais d\'une lecture qui échoue toujours, liste au calme : YouTube reste caché', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, artistFans: 1000 })], { listVideos: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 5));

      expect(api.listVideos).toHaveBeenCalledTimes(1 + CANDIDATES_VIDEOS_GRACE_POLLS);
      expect(store.videosConfigured()).toBe(false);
    });

    it('ne relit plus les vidéos quand YouTube est fermé (configured faux), même avec un identifiant sans détail', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, status: 'pending', youtubeVideoId: 'abc', youtubeState: 'found' })], {
        listVideos: vi.fn(async () => ({ configured: false, unavailable: false, items: [] })),
      });
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * 4);

      expect(api.listVideos).toHaveBeenCalledTimes(1);
    });

    it('arrête de réessayer une lecture qui échoue toujours, après le délai de grâce', async () => {
      vi.useFakeTimers();
      await setup([a], { listVideos: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 5));

      expect(api.listVideos).toHaveBeenCalledTimes(1 + CANDIDATES_VIDEOS_GRACE_POLLS);
    });

    it('ne relit pas les vidéos au sondage quand chaque vidéo a son détail', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, status: 'pending', youtubeVideoId: 'abc', youtubeState: 'found' })], { listVideos: vi.fn(async () => videos) });
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * 2);

      expect(api.listCandidates.mock.calls.length).toBeGreaterThan(2);
      expect(api.listVideos).toHaveBeenCalledTimes(1);
    });

    it('relit les vidéos quand un clip arrive après l\'ouverture : l\'identifiant sans détail ne se lit pas « disparu »', async () => {
      vi.useFakeTimers();
      let list = [candidate({ id: 1, status: 'pending' })];
      await setup(list, {
        listCandidates: vi.fn(async () => list),
        listVideos: vi.fn(async () => (list[0].youtubeVideoId === null ? { configured: true, unavailable: false, items: [] } : videos)),
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(store.videoDetails().size).toBe(0);

      list = [candidate({ id: 1, status: 'pending', youtubeVideoId: 'abc', youtubeState: 'found' })];
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * 2);

      expect(store.videoDetails().get(1)?.videoId).toBe('abc');
    });

    it('plafonne les relectures d\'une vidéo vraiment disparue (identifiant sans détail)', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, status: 'pending', youtubeVideoId: 'abc', youtubeState: 'found' })], {
        listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [] })),
      });
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 10));

      expect(api.listVideos).toHaveBeenCalledTimes(1 + CANDIDATES_VIDEOS_GRACE_POLLS);
    });

    it('un clip avec identifiant et sans détail est en attente tant qu\'il reste des relectures, puis plus (vidéo disparue)', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, status: 'pending', youtubeVideoId: 'abc', youtubeState: 'found' })], {
        listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [] })),
      });
      await vi.advanceTimersByTimeAsync(0);

      expect(store.videosConfigured()).toBe(true);
      expect(store.videosPending()).toBe(true);
      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 10));
      expect(store.videosPending()).toBe(false);
    });

    it('est en attente pendant une lecture en cours, puis plus une fois les vidéos lues', async () => {
      let release: (value: typeof videos) => void = () => undefined;
      await setup([a], { listVideos: vi.fn(() => new Promise<typeof videos>(resolve => { release = resolve; })) });
      expect(store.videosPending()).toBe(true);
      release(videos);
      await vi.waitFor(() => expect(store.videosPending()).toBe(false));
    });

    it('YouTube qui ne répond pas : en attente tant qu\'il reste des relectures, puis plus, mais toujours « indisponible » (le détail n\'est pas « disparu »)', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, status: 'pending', youtubeVideoId: 'abc', youtubeState: 'found' })], {
        listVideos: vi.fn(async () => ({ configured: true, unavailable: true, items: [] })),
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(store.videosUnavailable()).toBe(true);
      expect(store.videosPending()).toBe(true);

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 10));

      expect(api.listVideos).toHaveBeenCalledTimes(1 + CANDIDATES_VIDEOS_GRACE_POLLS);
      expect(store.videosUnavailable()).toBe(true);
      expect(store.videosPending()).toBe(false);
    });

    it('reloadVideos relit les vidéos seules, sans relire la liste : YouTube fermé entre-temps, plus rien ne s\'affiche', async () => {
      await setup([a], { listVideos: vi.fn(async () => videos) });
      await vi.waitFor(() => expect(store.videosConfigured()).toBe(true));
      const lists = api.listCandidates.mock.calls.length;
      api.listVideos.mockResolvedValue({ configured: false, unavailable: false, items: [] });

      await store.reloadVideos();

      expect(store.videosConfigured()).toBe(false);
      expect(store.videoDetails().size).toBe(0);
      expect(api.listCandidates.mock.calls).toHaveLength(lists);
    });

    it('garde un seul sondage programmé quand une lecture de vidéos échoue pendant une lecture de la liste', async () => {
      vi.useFakeTimers();
      await setup([candidate({ id: 1, artistFans: 1000 })], { listVideos: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });
      await vi.advanceTimersByTimeAsync(0);

      // Une écriture lit la liste et les vidéos ensemble : la lecture des vidéos qui échoue pendant celle de la liste laisse la liste reprogrammer le sondage.
      await store.removeVideo(1);
      await vi.advanceTimersByTimeAsync(0);

      expect(vi.getTimerCount()).toBe(1);
    });

    it('deux lectures de la liste qui se chevauchent ne bloquent pas le sondage : une lecture de vidéos qui échoue ensuite, au calme, le reprogramme jusqu\'à « indisponible »', async () => {
      vi.useFakeTimers();
      const calm = candidate({ id: 1, artistFans: 1000, youtubeVideoId: 'abc', youtubeState: 'found' });
      await setup([calm], { listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [{ candidateId: 1, video: detail('abc') }] })) });
      await vi.advanceTimersByTimeAsync(0);

      // Deux lectures de la liste qui se chevauchent : la plus ancienne est dépassée et repart sans rien écrire.
      await Promise.all([store.setSort('rank'), store.setSort('default')]);
      // Les vidéos tombent en panne, la liste est au calme : la relecture doit être reprogrammée, jusqu'à épuiser le budget.
      api.listVideos.mockRejectedValue(problem(503, 'common.unavailable'));
      await store.reloadVideos();
      expect(store.videosPending()).toBe(true);

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 5));

      expect(store.videosPending()).toBe(false);
      expect(store.videosUnavailable()).toBe(true);
    });

    it('prévisualise un lien : rend l\'issue typée sans rien enregistrer', async () => {
      await setup([a], { previewVideo: vi.fn(async () => ({ ok: true as const, value: detail('zzz') })) });

      const result = await store.previewVideo('https://youtu.be/zzz');

      expect(result).toEqual({ kind: 'outcome', outcome: { ok: true, value: detail('zzz') } });
      expect(api.setVideo).not.toHaveBeenCalled();
    });

    it('rend un refus attendu comme issue, et toute autre erreur comme erreur, sans lever', async () => {
      await setup([a], { previewVideo: vi.fn(async () => ({ ok: false as const, refusal: 'invalidLink' as const })) });
      expect(await store.previewVideo('x')).toEqual({ kind: 'outcome', outcome: { ok: false, refusal: 'invalidLink' } });

      api.previewVideo.mockRejectedValue(problem(500, 'common.unexpected'));
      const result = await store.previewVideo('x');
      expect(result.kind).toBe('error');
      if (result.kind === 'error') expect(result.error.code).toBe('common.unexpected');
    });

    it('relit la liste et les vidéos après setVideo', async () => {
      await setup([a]);
      await vi.waitFor(() => expect(api.listVideos).toHaveBeenCalledTimes(1));

      const outcome = await store.setVideo(1, 'https://youtu.be/abc');

      expect(api.setVideo).toHaveBeenCalledWith(1, 'https://youtu.be/abc');
      expect(outcome).toMatchObject({ kind: 'outcome', outcome: { ok: true } });
      expect(api.listVideos).toHaveBeenCalledTimes(2);
      expect(api.listCandidates).toHaveBeenCalledTimes(2);
    });

    it('relit la liste et les vidéos après removeVideo, et rend l\'erreur sans lever', async () => {
      await setup([a]);
      await vi.waitFor(() => expect(api.listVideos).toHaveBeenCalledTimes(1));

      expect(await store.removeVideo(1)).toBeNull();
      expect(api.removeVideo).toHaveBeenCalledWith(1);
      expect(api.listVideos).toHaveBeenCalledTimes(2);

      api.removeVideo.mockRejectedValue(problem(503, 'common.unavailable'));
      expect((await store.removeVideo(1))?.code).toBe('common.unavailable');
    });
  });

  describe('morceaux à comparer', () => {
    const tracks = [{ id: 9, deezerTrackId: 90, artist: 'A', title: 'T', releaseYear: null, match: null, inSas: false, usageCount: 0, lastUsedDate: null }];

    it('lit la liste, puis la relit quand la liste des candidats change et oublie les partis', async () => {
      let list = [a, b];
      await setup(list, { listCandidates: vi.fn(async () => list), candidateArtistTracks: vi.fn(async () => tracks) });
      await store.loadArtistTracks(1);
      await store.loadArtistTracks(2);
      expect(store.artistTracks().get(1)).toEqual({ status: 'ready', tracks });
      vi.mocked(api.candidateArtistTracks).mockClear();

      await store.load();
      expect(api.candidateArtistTracks).not.toHaveBeenCalled();

      list = [a];
      await store.load();
      expect(vi.mocked(api.candidateArtistTracks).mock.calls).toEqual([[1]]);
      expect([...store.artistTracks().keys()]).toEqual([1]);
    });

    it('dit une liste illisible', async () => {
      await setup([a], { candidateArtistTracks: vi.fn(async () => { throw problem(500, 'common.unexpected'); }) });

      await store.loadArtistTracks(1);

      expect(store.artistTracks().get(1)).toEqual({ status: 'error', tracks: [] });
    });
  });
});

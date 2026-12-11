import { TestBed } from '@angular/core/testing';
import { Candidate } from '../domain/candidates';
import { VideoOutcome } from '../domain/videos';
import { CandidateVideoFlowStore } from './candidate-video-flow.store';
import { CandidatesStore } from './candidates.store';
import { FakeCatalogueApi, candidate, fakeCatalogueApi, problem, provideCatalogueApiFake, videoDetail } from './testing/fake-catalogue-api';

describe('CandidateVideoFlowStore', () => {
  const list = [candidate({ id: 1 }), candidate({ id: 2 })];
  let api: FakeCatalogueApi;
  let flows: InstanceType<typeof CandidateVideoFlowStore>;
  let candidates: InstanceType<typeof CandidatesStore>;

  async function setup(overrides: Partial<FakeCatalogueApi> = {}, items: Candidate[] = list) {
    api = fakeCatalogueApi({ listCandidates: vi.fn(async () => items), ...overrides });
    TestBed.configureTestingModule({ providers: [CandidatesStore, CandidateVideoFlowStore, provideCatalogueApiFake(api)] });
    candidates = TestBed.inject(CandidatesStore);
    flows = TestBed.inject(CandidateVideoFlowStore);
    await candidates.load();
  }
  const refusal = (r: Extract<VideoOutcome<unknown>, { ok: false }>['refusal']) => vi.fn(async () => ({ ok: false as const, refusal: r }));
  const flowOf = (id: number) => flows.flows().get(id);

  describe('aperçu', () => {
    it('pose « en cours », puis l\'aperçu de la vidéo du lien, sans rien enregistrer', async () => {
      let release: (v: VideoOutcome<ReturnType<typeof videoDetail>>) => void = () => undefined;
      await setup({ previewVideo: vi.fn(() => new Promise(resolve => { release = resolve; })) });

      const pending = flows.preview(1, 'youtu.be/abc');
      expect(flowOf(1)).toMatchObject({ working: 'preview', preview: null, errorKey: null });
      release({ ok: true, value: videoDetail({ videoId: 'abcdefghijk' }) });
      await pending;

      expect(flowOf(1)).toMatchObject({ working: null, errorKey: null, preview: { videoId: 'abcdefghijk' } });
      expect(api.setVideo).not.toHaveBeenCalled();
    });

    it('dit un refus attendu par la table des codes, et une erreur d\'API par son code', async () => {
      await setup({ previewVideo: refusal('invalidLink') });
      await flows.preview(1, 'x');
      expect(flowOf(1)).toMatchObject({ working: null, preview: null, errorKey: 'errors.catalogue.youtube_invalid_link' });

      api.previewVideo.mockRejectedValue(problem(500, 'common.unexpected'));
      await flows.preview(1, 'x');
      expect(flowOf(1)?.errorKey).toBe('errors.common.unexpected');
    });

    it('YouTube qui n\'est plus branché ferme l\'étape et fait relire les vidéos', async () => {
      await setup({ previewVideo: refusal('notConfigured') });
      const reads = api.listVideos.mock.calls.length;

      await flows.preview(1, 'x');

      expect(flowOf(1)).toBeUndefined();
      await vi.waitFor(() => expect(api.listVideos.mock.calls.length).toBeGreaterThan(reads));
    });
  });

  describe('enregistrement', () => {
    async function withPreview(overrides: Partial<FakeCatalogueApi>) {
      await setup({ previewVideo: vi.fn(async () => ({ ok: true as const, value: videoDetail() })), ...overrides });
      await flows.preview(1, 'youtu.be/abc');
    }

    it('réussi : l\'étape est oubliée, et le store relit la liste et les vidéos', async () => {
      await withPreview({});
      const lists = api.listCandidates.mock.calls.length;

      await flows.save(1, 'youtu.be/abc');

      expect(flowOf(1)).toBeUndefined();
      expect(api.listCandidates.mock.calls.length).toBeGreaterThan(lists);
    });

    it('refus passager (indisponible, quota) ou erreur d\'API : l\'aperçu est gardé pour réessayer', async () => {
      await withPreview({ setVideo: refusal('quotaExceeded') });
      await flows.save(1, 'x');
      expect(flowOf(1)).toMatchObject({ working: null, errorKey: 'errors.catalogue.youtube_quota_exceeded', preview: expect.anything() });

      api.setVideo.mockRejectedValue(problem(503, 'catalogue.youtube_unavailable'));
      await flows.save(1, 'x');
      expect(flowOf(1)?.preview).not.toBeNull();
      expect(flowOf(1)?.errorKey).not.toBeNull();

      api.setVideo.mockRejectedValue(problem(500, 'common.unexpected'));
      await flows.save(1, 'x');
      expect(flowOf(1)?.preview).not.toBeNull();
    });

    it('verdict stable (lien invalide, vidéo introuvable) : l\'aperçu est effacé', async () => {
      await withPreview({ setVideo: refusal('notFound') });

      await flows.save(1, 'x');

      expect(flowOf(1)).toMatchObject({ preview: null, errorKey: 'errors.catalogue.youtube_video_not_found' });
    });

    it('YouTube qui n\'est plus branché ferme l\'étape', async () => {
      await withPreview({ setVideo: refusal('notConfigured') });

      await flows.save(1, 'x');

      expect(flowOf(1)).toBeUndefined();
    });
  });

  describe('retrait', () => {
    it('réussi : l\'étape est oubliée ; en erreur : l\'erreur se dit dans le bloc', async () => {
      await setup();
      await flows.remove(1);
      expect(flowOf(1)).toBeUndefined();
      expect(api.removeVideo).toHaveBeenCalledWith(1);

      api.removeVideo.mockRejectedValue(problem(500, 'common.unexpected'));
      await flows.remove(1);
      expect(flowOf(1)).toMatchObject({ working: null, errorKey: 'errors.common.unexpected' });
    });
  });

  describe('un appel en retard ne touche pas une étape plus récente', () => {
    it('un ancien aperçu ne remplace pas le nouveau, un ancien enregistrement ne referme pas le nouveau panneau', async () => {
      const releases: ((v: VideoOutcome<ReturnType<typeof videoDetail>>) => void)[] = [];
      await setup({ previewVideo: vi.fn(() => new Promise(resolve => { releases.push(resolve); })) });

      const first = flows.preview(1, 'a');
      flows.reset(1);
      const second = flows.preview(1, 'b');
      releases[0]({ ok: true, value: videoDetail({ videoId: 'aaaaaaaaaaa' }) });
      await first;
      expect(flowOf(1)).toMatchObject({ working: 'preview', preview: null });

      releases[1]({ ok: true, value: videoDetail({ videoId: 'bbbbbbbbbbb' }) });
      await second;
      expect(flowOf(1)?.preview?.videoId).toBe('bbbbbbbbbbb');
    });

    it('un ancien retrait en erreur n\'efface pas l\'étape du nouveau retrait', async () => {
      const rejections: ((e: unknown) => void)[] = [];
      await setup({ removeVideo: vi.fn(() => new Promise<void>((_, reject) => { rejections.push(reject); })) });

      const first = flows.remove(1);
      flows.reset(1);
      const second = flows.remove(1);
      rejections[0](problem(500, 'common.unexpected'));
      await first;

      expect(flowOf(1)).toMatchObject({ working: 'remove', errorKey: null });
      rejections[1](problem(500, 'common.unexpected'));
      await second;
    });

    it('deux candidats ne se gênent pas', async () => {
      let release: (v: VideoOutcome<ReturnType<typeof videoDetail>>) => void = () => undefined;
      await setup({ previewVideo: vi.fn(() => new Promise(resolve => { release = resolve; })) });

      const one = flows.preview(1, 'a');
      flows.reset(2);

      expect(flowOf(1)?.working).toBe('preview');
      release({ ok: true, value: videoDetail() });
      await one;
    });
  });

  describe('candidats qui quittent la liste', () => {
    it('perdent leur étape, les autres gardent la leur', async () => {
      await setup({}, list);
      TestBed.tick();
      flows.preview(1, 'a');
      flows.preview(2, 'b');
      await Promise.resolve();
      expect(flowOf(1)).toBeDefined();
      expect(flowOf(2)).toBeDefined();

      api.listCandidates.mockResolvedValue([list[1]]);
      await candidates.setSort('rank');
      TestBed.tick();

      expect(flowOf(1)).toBeUndefined();
      expect(flowOf(2)).toBeDefined();
    });
  });
});

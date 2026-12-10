import { TestBed } from '@angular/core/testing';
import { AdminCounts } from './admin-counts';
import { SourcesStore } from './sources.store';
import { FakeCatalogueApi, checkedPlaylist, contributionsSettings, votesSettings, fakeCatalogueApi, followedPlaylist, problem, provideCatalogueApiFake, sources } from './testing/fake-catalogue-api';

describe('SourcesStore', () => {
  let api: FakeCatalogueApi;
  let store: InstanceType<typeof SourcesStore>;

  async function setup(overrides: Partial<FakeCatalogueApi> = {}) {
    api = fakeCatalogueApi(overrides);
    TestBed.configureTestingModule({ providers: [SourcesStore, provideCatalogueApiFake(api)] });
    store = TestBed.inject(SourcesStore);
    await store.load();
  }

  it('lit l\'écran : playlists, pool par années, rythme', async () => {
    await setup();

    expect(store.isFulfilled()).toBe(true);
    expect(store.sources()?.playlists).toHaveLength(1);
    expect(store.sources()?.pool.bands).toHaveLength(5);
    expect(store.sources()?.enabled).toBe(false);
  });

  it('dit à la navigation si une playlist n\'a jamais été lue (le point du bouton Sources), à chaque lecture', async () => {
    await setup({ getSources: vi.fn(async () => sources({ playlists: [followedPlaylist({ lastReadAt: null })] })) });
    const counts = TestBed.inject(AdminCounts);
    expect(counts.sourcesAttention()).toBe(true);

    api.getSources.mockResolvedValue(sources({ playlists: [followedPlaylist({ lastReadAt: new Date('2026-12-01T09:00:00Z') }), followedPlaylist({ playlistId: 2, lastReadAt: new Date('2026-12-01T09:00:00Z') })] }));
    await store.load();
    expect(counts.sourcesAttention()).toBe(false);
  });

  it('dit l\'erreur de lecture quand l\'écran ne charge pas', async () => {
    await setup({ getSources: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });

    expect(store.error()?.code).toBe('common.unavailable');
    expect(store.sources()).toBeNull();
  });

  it('vérifie une playlist sans la suivre, ni relire l\'écran', async () => {
    await setup();

    const error = await store.check('888');

    expect(error).toBeNull();
    expect(api.checkPlaylist).toHaveBeenCalledWith('888');
    expect(store.checked()).toEqual(checkedPlaylist());
    expect(api.followPlaylist).not.toHaveBeenCalled();
    expect(api.getSources).toHaveBeenCalledTimes(1);
  });

  it('rend l\'erreur d\'une vérification et ne garde rien de vérifié', async () => {
    await setup({ checkPlaylist: vi.fn(async () => { throw problem(422, 'catalogue.playlist_not_found'); }) });

    const error = await store.check('888');

    expect(error?.code).toBe('catalogue.playlist_not_found');
    expect(store.checked()).toBeNull();
    expect(store.busy()).toBe(false);
  });

  it('reste occupé jusqu\'à la relecture de l\'écran, pour qu\'un second clic ne parte pas avec les anciennes valeurs', async () => {
    await setup();
    let release: () => void = () => undefined;
    api.getSources.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve(sources()); }));

    const saving = store.saveContributions(true, 80);
    await vi.waitFor(() => expect(api.getSources).toHaveBeenCalledTimes(2));
    expect(store.busy()).toBe(true);

    release();
    await saving;
    expect(store.busy()).toBe(false);
  });

  it('suit une playlist puis relit l\'écran', async () => {
    await setup();
    await store.check('888');

    const error = await store.follow('888');

    expect(error).toBeNull();
    expect(api.followPlaylist).toHaveBeenCalledWith('888');
    expect(store.checked()).toBeNull();
    expect(api.getSources).toHaveBeenCalledTimes(2);
  });

  it('rend le refus d\'un doublon et relit quand même l\'écran', async () => {
    await setup({ followPlaylist: vi.fn(async () => { throw problem(409, 'catalogue.playlist_already_followed'); }) });

    const error = await store.follow('888');

    expect(error?.code).toBe('catalogue.playlist_already_followed');
    expect(api.getSources).toHaveBeenCalledTimes(2);
  });

  it('retire une playlist', async () => {
    await setup();

    await store.unfollow(5310238702);

    expect(api.unfollowPlaylist).toHaveBeenCalledWith(5310238702);
    expect(api.getSources).toHaveBeenCalledTimes(2);
  });

  it('enregistre l\'interrupteur et le nombre par passage', async () => {
    await setup();

    await store.saveSettings(true, 12);

    expect(api.updateSourcesSettings).toHaveBeenCalledWith(true, 12);
  });

  it('retient si le passage est parti ou si l\'interrupteur est fermé', async () => {
    await setup({ getSources: vi.fn(async () => sources({ enabled: true })) });

    await store.run();
    expect(store.lastRun()).toBe(true);

    api.runSuggestions.mockResolvedValueOnce(false);
    await store.run();
    expect(store.lastRun()).toBe(false);
  });

  it('lit aussi les réglages des propositions des contributeurs', async () => {
    await setup();

    expect(store.contributions()).toEqual(contributionsSettings());
  });

  it('enregistre l\'interrupteur des propositions et le plafond du sas, puis relit', async () => {
    await setup();
    api.getContributionsSettings.mockResolvedValue(contributionsSettings({ enabled: false, maxSasToTreat: 80 }));

    const error = await store.saveContributions(false, 80);

    expect(error).toBeNull();
    expect(api.updateContributionsSettings).toHaveBeenCalledWith(false, 80);
    expect(store.contributions()?.enabled).toBe(false);
    expect(store.contributions()?.maxSasToTreat).toBe(80);
  });

  it('rend l\'erreur d\'un plafond refusé', async () => {
    await setup({ updateContributionsSettings: vi.fn(async () => { throw problem(400, 'common.bad_request'); }) });

    const error = await store.saveContributions(true, 0);

    expect(error?.code).toBe('common.bad_request');
  });

  it('lit les réglages du vote et les enregistre', async () => {
    await setup();
    expect(store.votes()).toEqual(votesSettings());

    const error = await store.saveVotes(30, 5);

    expect(error).toBeNull();
    expect(api.updateVotesSettings).toHaveBeenCalledWith(30, 5);
    expect(api.getVotesSettings).toHaveBeenCalledTimes(2);
  });

  describe('Clips YouTube', () => {
    it('lit le statut YouTube avec les Sources', async () => {
      await setup({ getSources: vi.fn(async () => sources({ youtube: { configured: true, enabled: true, findClipsEnabled: true, searchesToday: 5, pendingCount: 3 } })) });

      expect(store.sources()?.youtube.searchesToday).toBe(5);
      expect(store.sources()?.youtube.pendingCount).toBe(3);
    });

    it('cherche les clips, garde le compte rendu et relit l\'écran', async () => {
      await setup({ findClips: vi.fn(async () => ({ ok: true as const, value: 7 })) });
      expect(store.clipsFound()).toBeNull();

      expect(await store.findClips()).toBeNull();

      expect(store.clipsFound()).toBe(7);
      expect(store.clipsRefusal()).toBeNull();
      expect(api.getSources).toHaveBeenCalledTimes(2);
    });

    it('garde le refus attendu (quota épuisé) sans compte rendu ni erreur', async () => {
      await setup({ findClips: vi.fn(async () => ({ ok: false as const, refusal: 'quotaExceeded' as const })) });

      expect(await store.findClips()).toBeNull();

      expect(store.clipsFound()).toBeNull();
      expect(store.clipsRefusal()).toBe('quotaExceeded');
    });

    it('oublie le refus (quota) et le compte rendu quand l\'écran est relu', async () => {
      await setup({ findClips: vi.fn(async () => ({ ok: false as const, refusal: 'quotaExceeded' as const })) });
      await store.findClips();
      expect(store.clipsRefusal()).toBe('quotaExceeded');

      await store.load();

      expect(store.clipsRefusal()).toBeNull();
      expect(store.clipsFound()).toBeNull();
    });

    it('un nouveau clic oublie le refus d\'avant, et un refus efface le compte rendu', async () => {
      await setup({ findClips: vi.fn(async () => ({ ok: false as const, refusal: 'quotaExceeded' as const })) });
      await store.findClips();
      api.findClips.mockResolvedValue({ ok: true, value: 4 });

      await store.findClips();

      expect(store.clipsRefusal()).toBeNull();
      expect(store.clipsFound()).toBe(4);

      api.findClips.mockResolvedValue({ ok: false, refusal: 'notConfigured' });
      await store.findClips();

      expect(store.clipsFound()).toBeNull();
      expect(store.clipsRefusal()).toBe('notConfigured');
    });

    it('rend l\'erreur du serveur et oublie le dernier compte rendu quand on relance', async () => {
      await setup({ findClips: vi.fn(async () => ({ ok: true as const, value: 2 })) });
      await store.findClips();
      api.findClips.mockRejectedValue(problem(503, 'common.unavailable'));

      const error = await store.findClips();

      expect(error?.code).toBe('common.unavailable');
      expect(store.clipsFound()).toBeNull();
    });
  });

  it('garde l\'écran Sources quand seuls les réglages du vote ne se lisent pas', async () => {
    await setup({ getVotesSettings: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });

    expect(store.isFulfilled()).toBe(true);
    expect(store.votes()).toBeNull();
    expect(store.contributions()).not.toBeNull();
  });

  describe('relire les fans', () => {
    it('met les candidats sans fans en file, dit combien, et relit l\'écran', async () => {
      await setup({ getSources: vi.fn(async () => sources({ candidatesWithoutFans: 12 })), rereadCandidateFans: vi.fn(async () => 12) });
      expect(store.sources()?.candidatesWithoutFans).toBe(12);
      expect(store.fansQueued()).toBeNull();

      expect(await store.rereadFans()).toBeNull();

      expect(api.rereadCandidateFans).toHaveBeenCalledTimes(1);
      expect(store.fansQueued()).toBe(12);
      expect(api.getSources).toHaveBeenCalledTimes(2);
    });

    it('rend l\'erreur du serveur sans rien dire de mis en file', async () => {
      await setup({ rereadCandidateFans: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });

      const error = await store.rereadFans();

      expect(error?.code).toBe('common.unavailable');
      expect(store.fansQueued()).toBeNull();
    });

    it('oublie le dernier compte rendu quand on relance', async () => {
      await setup({ rereadCandidateFans: vi.fn(async () => 3) });
      await store.rereadFans();
      expect(store.fansQueued()).toBe(3);

      api.rereadCandidateFans.mockResolvedValue(0);
      await store.rereadFans();

      expect(store.fansQueued()).toBe(0);
    });
  });

  it('garde l\'écran Sources quand seuls les réglages des contributeurs ne se lisent pas', async () => {
    await setup({ getContributionsSettings: vi.fn(async () => { throw problem(503, 'common.unavailable'); }) });

    expect(store.error()).toBeNull();
    expect(store.sources()?.playlists).toHaveLength(1);
    expect(store.contributions()).toBeNull();
  });
});

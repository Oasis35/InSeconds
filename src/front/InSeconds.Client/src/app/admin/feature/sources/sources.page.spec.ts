import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { AdminCounts } from '../../data-access/admin-counts';
import { VideoOutcome } from '../../domain/videos';
import { FakeCatalogueApi, checkedPlaylist, contributionsSummary, votesSummary, fakeCatalogueApi, followedPlaylist, problem, provideCatalogueApiFake, sources } from '../../data-access/testing/fake-catalogue-api';
import { SourcesPage } from './sources.page';

describe('SourcesPage', () => {
  let api: FakeCatalogueApi;

  async function render(overrides: Partial<FakeCatalogueApi> = {}) {
    api = fakeCatalogueApi(overrides);
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([]), provideCatalogueApiFake(api)] });
    const fixture = TestBed.createComponent(SourcesPage);
    const settle = async () => { await fixture.whenStable(); await flushMicrotasks(); fixture.detectChanges(); };
    fixture.detectChanges();
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const q = <T extends HTMLElement>(testid: string) => el.querySelector<T>(`[data-testid="${testid}"]`)!;
    const type = async (testid: string, value: string) => {
      const input = q<HTMLInputElement>(testid);
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    return { el, q, settle, type };
  }

  it('range les sources en lignes d\'un tableau : Deezer, YouTube, puis Contributeurs, chacune avec son logo ou son nom', async () => {
    const { el, q } = await render();

    const rows = Array.from(el.querySelectorAll('[data-testid="sources-table"] [data-testid^="sources-group-"]')).filter(g => g.tagName === 'APP-SOURCE-ROW').map(g => g.getAttribute('data-testid'));
    expect(rows).toEqual(['sources-group-deezer', 'sources-group-youtube', 'sources-group-contributors', 'sources-group-musicbrainz']);
    expect(q('sources-group-deezer-title').querySelector('img')!.getAttribute('src')).toBe('logos/deezer.svg');
    expect(q('sources-group-youtube-title').querySelector('img')!.getAttribute('src')).toBe('logos/youtube-logo.png');
    expect(q('sources-group-deezer').contains(q('sources-fans'))).toBe(true);
    expect(q('sources-group-deezer').contains(q('playlist-input'))).toBe(true);
    expect(q('sources-group-contributors').contains(q('contributors-week'))).toBe(true);
    expect(q('sources-table').contains(q('sources-pool'))).toBe(false);
  });

  describe('fil en tête', () => {
    it('dit les sources ouvertes, le pool et ce qui manque', async () => {
      const { q } = await render({ getSources: vi.fn(async () => sources({ enabled: true })) });

      expect(q('flow-sources-value').textContent).toContain('flow.sourcesValue');
      expect(q('flow-pool-value').textContent).toBe('100');
      expect(q('flow-missing-value').textContent).toContain('balance.band.range');
    });

    it('lit le nombre de candidats du sas dans les effectifs de l\'admin', async () => {
      const { q, settle } = await render();
      expect(q('flow-validate-value').textContent).toBe('-');

      TestBed.inject(AdminCounts).setCandidates(7);
      await settle();

      expect(q('flow-validate-value').textContent).toBe('7');
    });

    it('dit le dernier passage de Deezer d\'après les playlists lues', async () => {
      const { q } = await render({ getSources: vi.fn(async () => sources({ playlists: [followedPlaylist({ lastReadAt: new Date('2026-12-15T09:00:00Z'), lastAdded: 4 })] })) });

      expect(q('flow-sources-sub').textContent).toContain('flow.lastPass');
      expect(q('deezer-last').textContent).toContain('table.lastDeezer');
    });
  });

  describe('ligne Deezer', () => {
    it('dit l\'état, le réglage et ce qui demande un coup d\'œil, détail fermé', async () => {
      const { q } = await render({ getSources: vi.fn(async () => sources({ enabled: true, candidatesWithoutFans: 1 })) });

      expect(q('deezer-state').textContent).toContain('state.open');
      expect(q('rhythm-setting').textContent).toContain('table.perRun');
      expect(q('deezer-never-read').textContent).toContain('table.neverRead');
      expect(q('deezer-fans-hint')).not.toBeNull();
      expect(q('sources-deezer-toggle').getAttribute('aria-expanded')).toBe('false');
    });

    it('dit « jamais passé » tant qu\'aucune playlist n\'a été lue', async () => {
      const { q } = await render();

      expect(q('deezer-last').textContent).toContain('table.neverPassed');
    });

    it('déplie le détail au toucher', async () => {
      const { q, settle } = await render();

      q('sources-deezer-toggle').click();
      await settle();

      expect(q('sources-deezer-toggle').getAttribute('aria-expanded')).toBe('true');
      expect(q('sources-deezer-body').classList.contains('hidden')).toBe(false);
    });

    it('lie chaque playlist à sa page Deezer', async () => {
      const { q } = await render();

      expect(q<HTMLAnchorElement>('playlist-link').getAttribute('href')).toBe('https://www.deezer.com/playlist/5310238702');
    });
  });

  describe('fans des artistes', () => {
    it('dit combien de candidats attendent leurs fans, avec « Relire les fans » actif', async () => {
      const { q } = await render({ getSources: vi.fn(async () => sources({ candidatesWithoutFans: 12 })) });

      expect(q('sources-fans-summary').textContent).toContain('admin.sasSources.fans.summaryTodo');
      expect(q<HTMLButtonElement>('fans-reread').disabled).toBe(false);
    });

    it('grise le bouton quand tous les candidats ont leurs fans', async () => {
      const { q } = await render();

      expect(q('sources-fans-summary').textContent).toContain('admin.sasSources.fans.summaryDone');
      expect(q<HTMLButtonElement>('fans-reread').disabled).toBe(true);
    });

    it('met les candidats en file au clic et le dit', async () => {
      const { q, settle } = await render({ getSources: vi.fn(async () => sources({ candidatesWithoutFans: 12 })), rereadCandidateFans: vi.fn(async () => 12) });

      q('fans-reread').click();
      await settle();

      expect(api.rereadCandidateFans).toHaveBeenCalledTimes(1);
      expect(q('fans-queued')).not.toBeNull();
      expect(q('sources-fans-summary').textContent).toContain('admin.sasSources.fans.summaryQueued');
    });

    it('dit l\'erreur d\'un refus du serveur', async () => {
      const { q, settle } = await render({
        getSources: vi.fn(async () => sources({ candidatesWithoutFans: 2 })),
        rereadCandidateFans: vi.fn(async () => { throw problem(503, 'common.unavailable'); }),
      });

      q('fans-reread').click();
      await settle();

      expect(q('fans-error')).not.toBeNull();
      expect(q('fans-queued')).toBeNull();
    });
  });

  describe('clips YouTube', () => {
    it('sans clé : pas de bouton « Détail » ni de recherche, et l\'état dit la clé absente', async () => {
      const { q } = await render();

      expect(q('sources-youtube-toggle')).toBeNull();
      expect(q('clips-state').textContent).toContain('state.noKey');
    });

    const youtube = (overrides: Partial<ReturnType<typeof sources>['youtube']> = {}) =>
      ({ configured: true, enabled: true, findClipsEnabled: true, searchesToday: 37, pendingCount: 12, ...overrides });
    const withYoutube = (overrides = {}) => ({ getSources: vi.fn(async () => sources({ youtube: youtube(overrides) })) });

    it('sans clé : le groupe reste là, avec une phrase, sans interrupteur ni bouton', async () => {
      const { q } = await render();

      expect(q('sources-clips-summary').textContent).toContain('summaryNoKey');
      expect(q('clips-no-key-help')).not.toBeNull();
      expect(q('clips-key')).toBeNull();
      expect(q('clips-enabled')).toBeNull();
      expect(q('clips-find')).toBeNull();
    });

    it('dit l\'état des deux interrupteurs, en lecture seule, avec le lien vers la page Réglages', async () => {
      const { q } = await render(withYoutube({ enabled: true, findClipsEnabled: false }));

      expect(q('clips-enabled').textContent).toContain('clips.open');
      expect(q('clips-find-enabled').textContent).toContain('clips.closedF');
      expect(q('clips-enabled').tagName).toBe('DD');
      expect(q('clips-settings-link')!.getAttribute('href')).toBe('/admin/reglages');
    });

    it('ne dit pas la clé d\'API à l\'écran', async () => {
      const { q } = await render(withYoutube());

      expect(q('clips-key')).toBeNull();
    });

    it('dit les recherches du jour et les candidats en attente (absents à zéro)', async () => {
      const { q } = await render(withYoutube());

      expect(q('clips-searches').textContent).toContain('37');
      expect(q('clips-pending').textContent).toContain('12');
      expect(q('sources-clips-summary').textContent).toContain('summaryPending');
    });

    it('cache la ligne des candidats en attente à zéro', async () => {
      const { q } = await render(withYoutube({ pendingCount: 0 }));

      expect(q('clips-pending')).toBeNull();
      expect(q('sources-clips-summary').textContent).not.toContain('summaryPending');
    });

    it('grise le bouton quand la fonction est fermée', async () => {
      const { q } = await render(withYoutube({ enabled: false }));

      expect(q<HTMLButtonElement>('clips-find').disabled).toBe(true);
      expect(q('clips-off-help')).not.toBeNull();
    });

    it('lance la recherche au clic et dit combien de clips sont en file', async () => {
      const { q, settle } = await render({ ...withYoutube(), findClips: vi.fn(async (): Promise<VideoOutcome<number>> => ({ ok: true, value: 12 })) });

      expect(q<HTMLButtonElement>('clips-find').disabled).toBe(false);
      q('clips-find').click();
      await settle();

      expect(api.findClips).toHaveBeenCalledTimes(1);
      expect(q('clips-found').textContent).toContain('clips.found');
      expect(q('clips-quota')).toBeNull();
    });

    it('quota épuisé : le bouton se grise et la phrase en ambre le dit', async () => {
      const { q, settle } = await render({ ...withYoutube(), findClips: vi.fn(async (): Promise<VideoOutcome<number>> => ({ ok: false, refusal: 'quotaExceeded' })) });

      q('clips-find').click();
      await settle();

      expect(q('clips-quota')).not.toBeNull();
      expect(q<HTMLButtonElement>('clips-find').disabled).toBe(true);
      expect(q('sources-clips-summary').textContent).toContain('summaryQuota');
      expect(q('clips-found')).toBeNull();
    });

    it('relier le bouton grisé à sa raison (fonction fermée, puis quota)', async () => {
      const closed = await render(withYoutube({ enabled: false }));
      expect(closed.q('clips-find').getAttribute('aria-describedby')).toBe('clips-off-help');
      expect(closed.el.querySelector('#clips-off-help')).not.toBeNull();
    });

    it('quota : le bouton pointe vers la phrase du quota', async () => {
      const { q, el, settle } = await render({ ...withYoutube(), findClips: vi.fn(async (): Promise<VideoOutcome<number>> => ({ ok: false, refusal: 'quotaExceeded' })) });
      expect(q('clips-find').getAttribute('aria-describedby')).toBeNull();

      q('clips-find').click();
      await settle();

      expect(q('clips-find').getAttribute('aria-describedby')).toBe('clips-quota');
      expect(el.querySelector('#clips-quota')).not.toBeNull();
    });

    it('un second clic efface le refus d\'avant, et le bouton attend pendant l\'envoi', async () => {
      let release: (outcome: VideoOutcome<number>) => void = () => undefined;
      const findClips = vi.fn<() => Promise<VideoOutcome<number>>>()
        .mockResolvedValueOnce({ ok: false, refusal: 'notConfigured' })
        .mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
      const { q, settle } = await render({ ...withYoutube(), findClips });
      q('clips-find').click();
      await settle();
      expect(q('clips-error')).not.toBeNull();

      q('clips-find').click();
      await settle();

      expect(q('clips-error')).toBeNull();
      expect(q<HTMLButtonElement>('clips-find').disabled).toBe(true);
      q('clips-find').click();
      await settle();
      expect(findClips).toHaveBeenCalledTimes(2);

      release({ ok: true, value: 3 });
      await settle();
      expect(q('clips-found')).not.toBeNull();
      expect(q<HTMLButtonElement>('clips-find').disabled).toBe(false);
    });

    it('clé absente côté serveur : dit l\'erreur, sans compte rendu', async () => {
      const { q, settle } = await render({ ...withYoutube(), findClips: vi.fn(async (): Promise<VideoOutcome<number>> => ({ ok: false, refusal: 'notConfigured' })) });

      q('clips-find').click();
      await settle();

      expect(q('clips-error')).not.toBeNull();
      expect(q('clips-found')).toBeNull();
    });

    it('dit l\'erreur d\'un refus du serveur', async () => {
      const { q, settle } = await render({ ...withYoutube(), findClips: vi.fn(async (): Promise<VideoOutcome<number>> => { throw problem(503, 'common.unavailable'); }) });

      q('clips-find').click();
      await settle();

      expect(q('clips-error')).not.toBeNull();
    });
  });

  it('arrive avec les détails fermés', async () => {
    const { q } = await render();

    for (const id of ['sources-deezer', 'sources-contributors']) expect(q(`${id}-toggle`).getAttribute('aria-expanded')).toBe('false');
  });

  it('dit ce qui manque au pool, avec la jauge toujours visible', async () => {
    const { q, el } = await render();

    // 2020-2022 : 8 % pour 20 % visés, le plus grand écart (sans traductions chargées, le texte est la clé).
    expect(q('sources-pool-summary').textContent).toContain('summaryShort');
    expect(el.querySelectorAll('[data-testid="balance-band"]')).toHaveLength(5);
    expect(el.querySelectorAll('[data-testid="balance-gap"]').length).toBeGreaterThan(0);
  });

  it('liste les playlists suivies, et retire celle qu\'on touche', async () => {
    const { q, el, settle } = await render();

    expect(el.querySelectorAll('[data-testid="playlist"]')).toHaveLength(1);
    q('playlist-unfollow').click();
    await settle();

    expect(api.unfollowPlaylist).toHaveBeenCalledWith(5310238702);
  });

  it('vérifie la playlist collée et montre ce que Deezer en dit', async () => {
    const { q, settle, type } = await render();
    await type('playlist-input', 'https://www.deezer.com/fr/playlist/888');

    q('playlist-check').click();
    await settle();

    expect(api.checkPlaylist).toHaveBeenCalledWith('https://www.deezer.com/fr/playlist/888');
    expect(q('playlist-checked').textContent).toContain('playlists.checked');
    expect(q('playlist-checked').textContent).not.toContain('checkedFollowed');
  });

  it('suit la playlist collée et vide le champ', async () => {
    const { q, settle, type } = await render();
    await type('playlist-input', '888');

    q('playlist-follow').click();
    await settle();

    expect(api.followPlaylist).toHaveBeenCalledWith('888');
    expect(q<HTMLInputElement>('playlist-input').value).toBe('');
  });

  it('garde la saisie et dit l\'erreur quand Deezer ne connaît pas la playlist', async () => {
    const { q, settle, type } = await render({ followPlaylist: vi.fn(async () => { throw problem(422, 'catalogue.playlist_not_found'); }) });
    await type('playlist-input', '888');

    q('playlist-follow').click();
    await settle();

    expect(q('playlist-error').textContent).toContain('errors.catalogue.playlist_not_found');
    expect(q<HTMLInputElement>('playlist-input').value).toBe('888');
  });

  it('désactive « Suivre » tant que rien n\'est collé', async () => {
    const { q } = await render();

    expect(q<HTMLButtonElement>('playlist-follow').disabled).toBe(true);
    expect(q<HTMLButtonElement>('playlist-check').disabled).toBe(true);
  });

  it('n\'offre plus d\'ajout au plafond de playlists suivies', async () => {
    const { q, el } = await render({
      getSources: vi.fn(async () => sources({ maxPlaylists: 1, playlists: [followedPlaylist()] })),
    });

    expect(q('playlists-full')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlist-input"]')).toBeNull();
  });

  it('les suggestions n\'ont plus ni interrupteur ni champ : leur état est dit, le réglage est dans la page Réglages', async () => {
    const { q } = await render();

    expect(q('rhythm-enabled')).toBeNull();
    expect(q('rhythm-per-run')).toBeNull();
    expect(q('rhythm-save')).toBeNull();
    expect(q('rhythm-settings-link')!.getAttribute('href')).toBe('/admin/reglages');
  });

  it('ne lance rien tant que l\'interrupteur est fermé, puis lance un passage', async () => {
    const closed = await render();
    expect(closed.q<HTMLButtonElement>('rhythm-run').disabled).toBe(true);
    TestBed.resetTestingModule();

    const open = await render({ getSources: vi.fn(async () => sources({ enabled: true })) });
    open.q('rhythm-run').click();
    await open.settle();

    expect(api.runSuggestions).toHaveBeenCalled();
    expect(open.q('rhythm-started')).not.toBeNull();
  });

  it('dit « pas encore lue » ou le dernier passage d\'une playlist', async () => {
    const { el } = await render({
      getSources: vi.fn(async () => sources({
        playlists: [followedPlaylist(), followedPlaylist({ playlistId: 888, title: 'Hits France 2020', lastReadAt: new Date('2026-11-30T09:00:00Z'), lastAdded: 12 })],
      })),
    });

    const lines = Array.from(el.querySelectorAll('[data-testid="playlist"]')).map(li => li.textContent);
    expect(lines[0]).toContain('admin.sasSources.playlists.neverRead');
    expect(lines[1]).toContain('admin.sasSources.playlists.lastRun');
  });

  it('montre « Vérifier » : une playlist déjà suivie est signalée', async () => {
    const { q, settle, type } = await render({ checkPlaylist: vi.fn(async () => checkedPlaylist({ alreadyFollowed: true })) });
    await type('playlist-input', '888');

    q('playlist-check').click();
    await settle();

    expect(q('playlist-checked').textContent).toContain('checkedFollowed');
  });

  describe('ligne Contributeurs', () => {
    it('dit l\'état d\'ouverture, le nombre de contributeurs et la semaine, avec le lien vers Joueurs', async () => {
      const { q } = await render({ getContributionsSummary: vi.fn(async () => contributionsSummary({ contributors: 3, proposalsThisWeek: 7 })) });

      expect(q('contributors-state').textContent).toContain('state.open');
      expect(q('contributors-week').textContent).toContain('table.weekLast');
      expect(q('contributors-people').textContent).toContain('table.people');
      expect(q<HTMLAnchorElement>('contributors-link').getAttribute('href')).toBe('/admin/joueurs');
    });

    it('n\'a plus ni interrupteur, ni plafond, ni bouton : le réglage est dans la page Réglages', async () => {
      const { q } = await render();

      for (const id of ['contributors-enabled', 'contributors-max-sas', 'contributors-save', 'votes-max-open', 'votes-min-votes', 'votes-save'])
        expect(q(id), id).toBeNull();
      expect(q('contributors-settings-link')!.getAttribute('href')).toBe('/admin/reglages');
    });

    it('montre les morceaux au vote en lecture seule', async () => {
      const { q } = await render({ getVotesSummary: vi.fn(async () => votesSummary({ open: 4 })) });

      expect(q('votes-open').textContent).toBe('4');
    });
  });

  describe('MusicBrainz', () => {
    const musicBrainz = {
      enabled: true, poolTotal: 100, poolChecked: 98, candidatesTotal: 5, candidatesChecked: 5, lastCheckedAt: new Date('2026-12-27T23:00:00Z'), lastCheckedCount: 12,
      waiting: [{ id: 1, artist: 'A', title: 'T', hasIsrc: true }, { id: 2, artist: 'B', title: 'U', hasIsrc: false }],
    };

    it('dit ce qui est vérifié et liste ce qui attend', async () => {
      const { q, el } = await render({ getSources: vi.fn(async () => sources({ musicBrainz })) });

      expect(q('musicbrainz-waiting').textContent).toContain('musicBrainz.waiting');
      expect(el.querySelectorAll('[data-testid="musicbrainz-track"]')).toHaveLength(2);
      expect(q('source-logo-musicbrainz').getAttribute('src')).toBe('logos/musicbrainz-logo.svg');
    });

    it('lance la vérification et dit ce qui est parti', async () => {
      const { q, settle } = await render({ getSources: vi.fn(async () => sources({ musicBrainz })), verifyMusicBrainz: vi.fn(async () => 2) });

      q('musicbrainz-verify').click();
      await settle();

      expect(api.verifyMusicBrainz).toHaveBeenCalledTimes(1);
      expect(q('musicbrainz-queued').textContent).toContain('musicBrainz.queued');
    });

    it('grise « Vérifier » quand la vérification est fermée', async () => {
      const { q } = await render({ getSources: vi.fn(async () => sources({ musicBrainz: { ...musicBrainz, enabled: false } })) });

      expect(q<HTMLButtonElement>('musicbrainz-verify').disabled).toBe(true);
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakeCatalogueApi, checkedPlaylist, contributionsSettings, votesSettings, fakeCatalogueApi, followedPlaylist, problem, provideCatalogueApiFake, sources } from '../../data-access/testing/fake-catalogue-api';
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

  it('regroupe les tuiles par source : Contributeurs, puis Deezer (son logo en intitulé)', async () => {
    const { el, q } = await render();

    const groups = Array.from(el.querySelectorAll('[data-testid^="sources-group-"]')).filter(g => g.tagName === 'SECTION').map(g => g.getAttribute('data-testid'));
    expect(groups).toEqual(['sources-group-contributors', 'sources-group-deezer']);
    expect(q('sources-group-deezer').contains(q('sources-playlists-toggle'))).toBe(true);
    expect(q('sources-group-deezer').contains(q('sources-rhythm-toggle'))).toBe(true);
    expect(q('sources-group-deezer').contains(q('sources-fans-toggle'))).toBe(true);
    expect(q('sources-group-contributors').contains(q('sources-contributors-toggle'))).toBe(true);
    expect(q('sources-group-deezer').contains(q('sources-pool-toggle'))).toBe(false);
    expect(q('sources-group-deezer-title').querySelector('img')!.getAttribute('src')).toBe('logos/deezer.svg');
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

  it('arrive avec cinq tuiles fermées, chacune avec son résumé', async () => {
    const { q } = await render();

    for (const id of ['sources-pool', 'sources-playlists', 'sources-rhythm', 'sources-contributors', 'sources-fans']) {
      expect(q(`${id}-toggle`).getAttribute('aria-expanded')).toBe('false');
    }
    expect(q('sources-playlists-summary')).not.toBeNull();
  });

  it('dit dans la tuile fermée ce qui manque au pool', async () => {
    const { q } = await render();

    // 2020-2022 : 8 % pour 20 % visés, le plus grand écart (sans traductions chargées, le texte est la clé).
    expect(q('sources-pool-summary').textContent).toContain('summaryShort');
  });

  it('déplie une tuile au toucher et montre la jauge', async () => {
    const { q, el, settle } = await render();

    q('sources-pool-toggle').click();
    await settle();

    expect(q('sources-pool-toggle').getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelectorAll('[data-testid="balance-band"]')).toHaveLength(5);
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

  it('ouvre et ferme les suggestions par l\'interrupteur', async () => {
    const { q, settle } = await render();

    q('rhythm-enabled').click();
    await settle();

    expect(api.updateSourcesSettings).toHaveBeenCalledWith(true, 20);
  });

  it('n\'enregistre le nombre par passage que s\'il est valide et changé', async () => {
    const { q, settle, type } = await render();
    expect(q<HTMLButtonElement>('rhythm-save').disabled).toBe(true);

    await type('rhythm-per-run', '0');
    expect(q<HTMLButtonElement>('rhythm-save').disabled).toBe(true);

    await type('rhythm-per-run', '12');
    expect(q<HTMLButtonElement>('rhythm-save').disabled).toBe(false);
    q('rhythm-save').click();
    await settle();

    expect(api.updateSourcesSettings).toHaveBeenCalledWith(false, 12);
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

  describe('tuile Contributeurs', () => {
    it('dit l\'état d\'ouverture, le nombre de contributeurs et la semaine, avec le lien vers Joueurs', async () => {
      const { q } = await render({ getContributionsSettings: vi.fn(async () => contributionsSettings({ contributors: 3, proposalsThisWeek: 7 })) });

      expect(q('sources-contributors-summary').textContent).toContain('summaryOn');
      expect(q('contributors-week').textContent).toContain('weekCount');
      expect(q<HTMLAnchorElement>('contributors-link').getAttribute('href')).toBe('/admin/joueurs');
    });

    it('ferme et rouvre les propositions par l\'interrupteur', async () => {
      const { q, settle } = await render();

      q('contributors-enabled').click();
      await settle();

      expect(api.updateContributionsSettings).toHaveBeenCalledWith(false, 50);
    });

    it('n\'enregistre le plafond que s\'il est dans les bornes et change', async () => {
      const { q, settle, type } = await render();
      expect(q<HTMLButtonElement>('contributors-save').disabled).toBe(true);

      await type('contributors-max-sas', '0');
      expect(q<HTMLButtonElement>('contributors-save').disabled).toBe(true);
      await type('contributors-max-sas', '501');
      expect(q<HTMLButtonElement>('contributors-save').disabled).toBe(true);

      await type('contributors-max-sas', '80');
      expect(q<HTMLButtonElement>('contributors-save').disabled).toBe(false);
      q('contributors-save').click();
      await settle();

      expect(api.updateContributionsSettings).toHaveBeenCalledWith(true, 80);
    });

    it('montre les votes dans la tuile : morceaux au vote, bornes', async () => {
      const { q, settle, type } = await render({ getVotesSettings: vi.fn(async () => votesSettings({ open: 4 })) });
      expect(q('votes-open').textContent).toBe('4');
      expect(q<HTMLButtonElement>('votes-save').disabled).toBe(true);

      await type('votes-max-open', '201');
      expect(q<HTMLButtonElement>('votes-save').disabled).toBe(true);
      await type('votes-max-open', '30');
      await type('votes-min-votes', '0');
      expect(q<HTMLButtonElement>('votes-save').disabled).toBe(true);
      await type('votes-min-votes', '5');
      expect(q<HTMLButtonElement>('votes-save').disabled).toBe(false);
      q('votes-save').click();
      await settle();

      expect(api.updateVotesSettings).toHaveBeenLastCalledWith(30, 5);
    });

    it('dit l\'erreur d\'un refus du serveur sur les votes', async () => {
      const { q, settle, type } = await render({ updateVotesSettings: vi.fn(async () => { throw problem(400, 'common.bad_request'); }) });

      await type('votes-max-open', '30');
      q('votes-save').click();
      await settle();

      expect(q('votes-error')).not.toBeNull();
    });

    it('dit l\'erreur d\'un refus du serveur', async () => {
      const { q, settle } = await render({ updateContributionsSettings: vi.fn(async () => { throw problem(400, 'common.bad_request'); }) });

      q('contributors-enabled').click();
      await settle();

      expect(q('contributors-error')).not.toBeNull();
    });
  });
});

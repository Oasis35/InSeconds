import { Location } from '@angular/common';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject, of } from 'rxjs';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { AudioPreviewPlayer, PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { DeezerSearchStore } from '../../data-access/deezer-search.store';
import { PoolStore } from '../../data-access/pool.store';
import {
  FakeCatalogueApi, deezerResult, fakeCatalogueApi, poolTrack, problem, provideCatalogueApiFake,
} from '../../data-access/testing/fake-catalogue-api';
import { PoolTrack } from '../../domain/pool-track';
import { CataloguePage } from './catalogue.page';
import { EditTrackDialog } from './edit-track/edit-track.dialog';
import { ReplaceTrackDialog } from './replace-track/replace-track.dialog';
import { DeleteTrackDialog } from './delete-track/delete-track.dialog';
import { PreviewTrackDialog } from '../../../core/audio-preview/preview-track.dialog';
import { fakeCooldownApi, provideCooldownApiFake } from '../../data-access/testing/fake-cooldown-api';
import { FakeForcedTracksApi, fakeForcedTracksApi, provideForcedTracksApiFake } from '../../data-access/testing/fake-forced-tracks-api';
import { flushMicrotasks } from '../../../core/testing/settle';

class FakeAudio implements PreviewAudio {
  paused = true; currentTime = 0; duration = 30; onended = null;
  readonly play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  readonly pause = vi.fn(() => { this.paused = true; });
}

describe('CataloguePage', () => {
  const eminem = poolTrack({ id: 1, deezerTrackId: 11, artist: 'Eminem', title: 'Lose Yourself', usageCount: 1, inCurrentChallenge: true });
  const sabrina = poolTrack({ id: 2, deezerTrackId: 12, artist: 'Sabrina Carpenter', title: 'Espresso' });
  const nicki = poolTrack({ id: 3, deezerTrackId: 13, artist: 'Nicki Minaj', title: 'Starships' });

  let api: FakeCatalogueApi;
  let forcedApi: FakeForcedTracksApi;
  let modal: { open: ReturnType<typeof vi.fn>; openSheet: ReturnType<typeof vi.fn> };
  /** Ce que la feuille d'un résultat Deezer rend à la page (« pool » par défaut ; `undefined` : fermée sans choix). */
  let chosen: 'pool' | 'vote' | undefined = 'pool';
  beforeEach(() => { chosen = 'pool'; });
  let router: { navigate: ReturnType<typeof vi.fn> };
  let location: { back: ReturnType<typeof vi.fn> };
  let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  async function render(options: { tracks?: PoolTrack[]; query?: Record<string, string>; api?: Partial<FakeCatalogueApi>; forcedApi?: Partial<FakeForcedTracksApi>; wide?: boolean } = {}) {
    forcedApi = fakeForcedTracksApi(options.forcedApi);
    api = fakeCatalogueApi({ listTracks: vi.fn(async () => options.tracks ?? [eminem, sabrina, nicki]), ...options.api });
    modal = { open: vi.fn(), openSheet: vi.fn(() => ({ closed: of(chosen) })) };
    // Le routeur de test applique `?morceau=` à l'adresse, comme le vrai : la page le relit par `queryParamMap`.
    const query = new Map(Object.entries(options.query ?? {}));
    params$ = new BehaviorSubject(convertToParamMap(options.query ?? {}));
    router = {
      navigate: vi.fn(async (_commands: unknown, extras: { queryParams?: Record<string, unknown> }) => {
        if (extras.queryParams && 'morceau' in extras.queryParams) {
          const value = extras.queryParams['morceau'];
          if (value === null) query.delete('morceau'); else query.set('morceau', String(value));
          params$.next(convertToParamMap(Object.fromEntries(query)));
        }
        return true;
      }),
    };
    location = { back: vi.fn(() => { query.delete('morceau'); params$.next(convertToParamMap(Object.fromEntries(query))); }) };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideCatalogueApiFake(api),
        provideCooldownApiFake(fakeCooldownApi()),
        provideForcedTracksApiFake(forcedApi),
        { provide: ModalService, useValue: modal },
        { provide: Router, useValue: router },
        { provide: Location, useValue: location },
        { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
        { provide: ActivatedRoute, useValue: { queryParamMap: params$, snapshot: { queryParamMap: convertToParamMap(options.query ?? {}) } } },
        { provide: PREVIEW_AUDIO_FACTORY, useValue: () => new FakeAudio() },
      ],
    });
    const fixture = TestBed.createComponent(CataloguePage);
    fixture.detectChanges();
    await fixture.whenStable();
    await flushMicrotasks();
    fixture.detectChanges();
    const injector = fixture.debugElement.injector;
    const element = fixture.nativeElement as HTMLElement;
    const click = (predicate: (b: HTMLButtonElement) => boolean) =>
      (Array.from(document.body.querySelectorAll('button')).find(predicate) as HTMLButtonElement).click();
    return {
      fixture, element, click,
      pool: injector.get(PoolStore), search: injector.get(DeezerSearchStore), player: injector.get(AudioPreviewPlayer),
      detect: async () => { await fixture.whenStable(); fixture.detectChanges(); },
      /** Ouvre la feuille de détail d'un morceau par le nom de son artiste, comme au clic. */
      openDetail: async (artist: string) => {
        const cell = Array.from(element.querySelectorAll<HTMLButtonElement>('[data-testid="open-track"]')).find(b => b.querySelector('span')?.textContent?.trim() === artist || b.textContent?.trim() === artist)!;
        cell.click();
        await fixture.whenStable();
        fixture.detectChanges();
      },
      /** Ouvre le menu « Actions (N) » de la barre d'outils. */
      openActions: async () => {
        element.querySelector<HTMLButtonElement>('[data-testid="actions-menu"]')!.click();
        await fixture.whenStable();
        fixture.detectChanges();
      },
      /** Ouvre le menu « ⋯ » de la ligne d'un morceau (PC) : son panneau est posé dans la couche du CDK, hors de la page. */
      openRowMenu: async (artist: string) => {
        const row = Array.from(element.querySelectorAll('tbody tr')).find(r => r.textContent?.includes(artist))!;
        row.querySelector<HTMLButtonElement>('[data-testid="row-more"]')!.click();
        await fixture.whenStable();
        fixture.detectChanges();
      },
      detailButton: (testId: string) => element.querySelector<HTMLButtonElement>('app-admin-detail [data-testid="' + testId + '"]'),
    };
  }

  it('charge le pool au démarrage et l\'affiche', async () => {
    const { element, pool } = await render();

    expect(api.listTracks).toHaveBeenCalledTimes(1);
    expect(pool.tracks()).toHaveLength(3);
    expect(element.querySelectorAll('tbody tr')).toHaveLength(3);
  });

  it('montre dans la barre de la vue Daily le cooldown appliqué aujourd\'hui, en vert au-delà du seuil d\'alerte', async () => {
    const { element, click, detect } = await render();
    expect(element.querySelector('[data-testid="pool-cooldown"]')).toBeNull();

    click(b => b.textContent?.includes('admin.pool.views.daily') ?? false);
    await detect();

    const cooldown = element.querySelector('[data-testid="pool-cooldown"]') as HTMLElement;
    expect(cooldown.textContent).toContain('admin.pool.cooldown');
    expect(cooldown.style.color).toBe('var(--color-success)');
  });

  it('le cooldown est replié en une ligne en tête de l\'onglet, et se règle une fois déplié', async () => {
    const { element, pool, detect } = await render();
    const setting = element.querySelector('[data-testid="cooldown-setting"]') as HTMLDetailsElement;

    expect(setting.open).toBe(false);
    expect(element.querySelector('[data-testid="cooldown-days"]')?.textContent).toContain('admin.pool.cooldownSetting.days');

    setting.open = true;
    const input = element.querySelector('#track-cooldown-percent-input') as HTMLInputElement;
    input.value = '50';
    input.dispatchEvent(new Event('input'));
    await detect();
    (Array.from(setting.querySelectorAll('button')).find(b => b.textContent?.includes('saveCooldown')) as HTMLButtonElement).click();
    await detect();

    expect(pool.cooldown()?.poolPercent).toBe(50);
    expect(pool.cooldownSave()).toBe('saved');
  });

  it('le sélecteur de vue donne le pool général puis la vue Daily, en lecture seule', async () => {
    const { element, click, detect, pool } = await render();
    expect(pool.view()).toBe('pool');
    expect(element.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(Array.from(element.querySelectorAll('button')).some(b => b.textContent?.includes('admin.pool.add'))).toBe(true);

    click(b => b.textContent?.includes('admin.pool.views.daily') ?? false);
    await detect();

    expect(pool.view()).toBe('daily');
    expect(element.querySelector('input[type="checkbox"]')).toBeNull();
    expect(Array.from(element.querySelectorAll('button')).some(b => b.textContent?.includes('admin.pool.add'))).toBe(false);
  });

  it('« ↗ » d\'une ligne de la vue Daily rouvre le pool sur ce morceau', async () => {
    const { click, detect, pool, openDetail, detailButton } = await render();
    click(b => b.textContent?.includes('admin.pool.views.daily') ?? false);
    await detect();
    await openDetail('Eminem');

    detailButton('detail-open-in-pool')!.click();
    await detect();

    expect(pool.view()).toBe('pool');
    expect(pool.filters().text).not.toBe('');
    expect(location.back).toHaveBeenCalled();
  });

  it('affiche l\'erreur de chargement avec son code', async () => {
    const { element } = await render({ api: { listTracks: vi.fn(async () => Promise.reject(problem(500, 'common.unexpected', 'trace-1'))) } });

    expect(element.querySelector('app-error-message')?.textContent).toContain('errors.common.unexpected');
    expect(element.querySelector('app-error-message')?.textContent).toContain('trace-1');
  });

  it('« Réessayer » relit le pool', async () => {
    const listTracks = vi.fn(async () => Promise.reject(problem(500, 'common.unexpected', 'trace-1')));
    const { fixture, element } = await render({ api: { listTracks } });
    const before = listTracks.mock.calls.length;

    (element.querySelector('[data-testid="admin-retry"]') as HTMLElement).click();
    await fixture.whenStable();

    expect(listTracks.mock.calls.length).toBeGreaterThan(before);
  });

  it('un chargement en échec n\'annonce pas un pool vide', async () => {
    const { element } = await render({ api: { listTracks: vi.fn(async () => Promise.reject(problem(500, 'common.unexpected'))) } });

    expect(element.querySelector('app-pool-table')).toBeNull();
    expect(element.textContent).not.toContain('admin.pool.empty');
  });

  describe('vue du pool dans l\'adresse', () => {
    it('reprend ?view=daily au chargement, et ignore une vue inconnue', async () => {
      const daily = await render({ query: { view: 'daily' } });
      expect(daily.pool.view()).toBe('daily');
      TestBed.resetTestingModule();

      const unknown = await render({ query: { view: 'nimportequoi' } });
      expect(unknown.pool.view()).toBe('pool');
    });

    it('écrit la vue dans l\'adresse une fois le pool chargé, et l\'efface pour le pool général', async () => {
      const { pool, detect } = await render({ query: { view: 'daily' } });
      await detect();
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
        queryParams: { page: null, view: 'daily', extrait: null }, replaceUrl: true,
      }));

      pool.setView('pool');
      await detect();

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { page: null, view: null, extrait: null } }));
    });
  });

  it('?extrait=absent (lien du panneau technique) ouvre le pool filtré sur les actifs sans extrait', async () => {
    const { pool } = await render({ query: { extrait: 'absent' } });

    expect(pool.filters().preview).toBe('missingActive');
  });

  describe('page de la grille dans l\'adresse', () => {
    const many = Array.from({ length: 40 }, (_, i) => poolTrack({ id: i + 1, deezerTrackId: i + 100, artist: `Artiste ${i}` }));

    it('reprend ?page= (à partir de 1) au chargement', async () => {
      const { pool } = await render({ tracks: many, query: { page: '2' } });

      expect(pool.page()).toBe(1);
    });

    it('écrit la page dans l\'adresse une fois le pool chargé, sans empiler l\'historique', async () => {
      const { pool, detect } = await render({ tracks: many, query: { page: '2' } });
      await detect();

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({
        queryParams: { page: 2, view: null, extrait: null }, queryParamsHandling: 'merge', replaceUrl: true,
      }));
      pool.previousPage();
      await detect();
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { page: null, view: null, extrait: null } }));
    });

    it('ignore une page invalide de l\'adresse', async () => {
      const { pool } = await render({ tracks: many, query: { page: 'abc' } });

      expect(pool.page()).toBe(0);
    });
  });

  describe('recherche et filtre liés', () => {
    it('sont liés par défaut', async () => {
      const { search } = await render();

      expect(search.linked()).toBe(true);
    });

    it('liés, taper dans le filtre du tableau remplit la recherche Deezer, et inversement', async () => {
      const { element, click, pool, search, detect } = await render();
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      await detect();
      const filter = element.querySelector<HTMLInputElement>('#pool-filter-text')!;
      const query = element.querySelector<HTMLInputElement>('app-search-panel input')!;

      filter.value = 'nicki minaj';
      filter.dispatchEvent(new Event('input'));
      expect(search.query()).toBe('nicki minaj');

      query.value = 'eminem';
      query.dispatchEvent(new Event('input'));
      expect(pool.filters().text).toBe('eminem');
    });

    it('liés mais panneau fermé, le filtre ne lance aucune recherche chez Deezer, et la réouverture reprend son texte', async () => {
      const { element, click, search, detect } = await render();
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      await detect();
      click(b => b.textContent?.includes('admin.pool.close') ?? false);
      await detect();

      const filter = element.querySelector<HTMLInputElement>('#pool-filter-text')!;
      filter.value = 'nicki minaj';
      filter.dispatchEvent(new Event('input'));
      expect(search.query()).toBe('');

      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      expect(search.query()).toBe('nicki minaj');
    });

    it('indépendants, rien ne se propage', async () => {
      const { element, click, pool, search, detect } = await render();
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      await detect();
      click(b => b.textContent?.includes('admin.addPanel.linked') ?? false);
      await detect();

      const filter = element.querySelector<HTMLInputElement>('#pool-filter-text')!;
      filter.value = 'eminem';
      filter.dispatchEvent(new Event('input'));

      expect(search.linked()).toBe(false);
      expect(pool.filters().text).toBe('eminem');
      expect(search.query()).toBe('');
    });

    it('en se liant, la recherche reprend le texte déjà tapé dans le filtre', async () => {
      const { pool, search, click, detect } = await render();
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      await detect();
      click(b => b.textContent?.includes('admin.addPanel.linked') ?? false);
      await detect();
      pool.setText('queen');

      click(b => b.textContent?.includes('admin.addPanel.unlinked') ?? false);

      expect(search.linked()).toBe(true);
      expect(search.query()).toBe('queen');
    });
  });

  describe('panneau d\'ajout', () => {
    it('s\'ouvre au-dessus du tableau, qui reste visible', async () => {
      const { element, click, detect } = await render();

      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      await detect();

      expect(element.querySelector('app-search-panel')).not.toBeNull();
      expect(element.querySelectorAll('tbody tr')).toHaveLength(3);
    });

    it('en se fermant, coupe l\'extrait écouté', async () => {
      const { click, player, search, detect } = await render();
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      await detect();
      player.toggle('https://preview/1.mp3');
      await flushMicrotasks();
      expect(player.playing()).toBe(true);

      click(b => b.textContent?.includes('admin.pool.close') ?? false);

      expect(search.open()).toBe(false);
      expect(player.playing()).toBe(false);
      expect(player.url()).toBeNull();
    });

    it('ajoute un résultat sans refermer le panneau, et le morceau rejoint le tableau', async () => {
      const added = poolTrack({ id: 9, deezerTrackId: 42, artist: 'E2E Artist', title: 'E2E Track' });
      const { element, click, search, detect } = await render({
        api: { searchDeezer: vi.fn(async () => [deezerResult()]) },
      });
      api.listTracks.mockResolvedValueOnce([eminem, sabrina, nicki]).mockResolvedValue([eminem, sabrina, nicki, added]);
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      search.setQuery('E2E Track');
      await vi.waitFor(() => expect(search.results()).toHaveLength(1), { timeout: 3000 }); // plus que le débounce de la recherche (SEARCH_DEBOUNCE_MS, en temps réel), moins que le délai du test
      await detect();

      click(b => b.getAttribute('aria-label') === 'admin.addPanel.addTrack');
      await flushMicrotasks();
      await detect();

      expect(modal.openSheet).toHaveBeenCalledTimes(1);
      expect(api.addTrack).toHaveBeenCalledWith(42);
      expect(api.sendTrackToVote).not.toHaveBeenCalled();
      expect(search.open()).toBe(true);
      expect(element.textContent).toContain('E2E Artist');
    });

    it('« Envoyer au vote » dépose le résultat au sas pour les contributeurs, sans l\'ajouter au pool', async () => {
      chosen = 'vote';
      const { click, search, detect } = await render({
        api: { searchDeezer: vi.fn(async () => [deezerResult()]) },
      });
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      search.setQuery('E2E Track');
      await vi.waitFor(() => expect(search.results()).toHaveLength(1), { timeout: 3000 });
      await detect();

      click(b => b.getAttribute('aria-label') === 'admin.addPanel.addTrack');
      await flushMicrotasks();
      await detect();

      expect(api.sendTrackToVote).toHaveBeenCalledWith(42);
      expect(api.addTrack).not.toHaveBeenCalled();
    });

    it('fermer la feuille sans choisir ne fait rien', async () => {
      chosen = undefined;
      const { click, search, detect } = await render({
        api: { searchDeezer: vi.fn(async () => [deezerResult()]) },
      });
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      search.setQuery('E2E Track');
      await vi.waitFor(() => expect(search.results()).toHaveLength(1), { timeout: 3000 });
      await detect();

      click(b => b.getAttribute('aria-label') === 'admin.addPanel.addTrack');
      await flushMicrotasks();

      expect(api.addTrack).not.toHaveBeenCalled();
      expect(api.sendTrackToVote).not.toHaveBeenCalled();
    });
  });

  describe('feuille de détail (téléphone)', () => {
    it('est fermée à l\'arrivée', async () => {
      const { element } = await render({ wide: false });

      expect(element.querySelector('app-admin-detail')).toBeNull();
    });

    it('un clic sur une ligne empile ?morceau= dans l\'adresse et ouvre la feuille de ce morceau', async () => {
      const { element, openDetail } = await render({ wide: false });

      await openDetail('Sabrina Carpenter');

      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { morceau: '2' }, replaceUrl: false }));
      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Sabrina Carpenter');
    });

    it('rouvre la feuille d\'un lien partagé (?morceau=)', async () => {
      const { element } = await render({ query: { morceau: '3' }, wide: false });

      expect(element.querySelector('[data-testid="admin-detail-title"]')?.textContent?.trim()).toBe('Nicki Minaj');
    });

    it('un morceau que le pool ne connaît pas referme la feuille', async () => {
      const { element, detect } = await render({ query: { morceau: '999' }, wide: false });
      await detect();

      expect(element.querySelector('app-admin-detail')).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { morceau: null }, replaceUrl: true }));
    });

    it('la croix revient en arrière dans l\'historique et la ferme ; passer d\'un morceau à l\'autre remplace l\'adresse', async () => {
      const { element, openDetail, detect } = await render({ wide: false });
      await openDetail('Sabrina Carpenter');
      await openDetail('Nicki Minaj');
      expect(router.navigate).toHaveBeenLastCalledWith([], expect.objectContaining({ queryParams: { morceau: '3' }, replaceUrl: true }));

      element.querySelector<HTMLButtonElement>('[data-testid="admin-detail-close"]')!.click();
      await detect();

      expect(location.back).toHaveBeenCalledTimes(1);
      expect(element.querySelector('app-admin-detail')).toBeNull();
    });

    it('le Retour du navigateur la ferme (l\'adresse perd ?morceau=)', async () => {
      const { element, openDetail, detect } = await render({ wide: false });
      await openDetail('Sabrina Carpenter');

      params$.next(convertToParamMap({}));
      await detect();

      expect(element.querySelector('app-admin-detail')).toBeNull();
    });

    it('marque la carte ouverte', async () => {
      const { element, openDetail } = await render({ wide: false });

      await openDetail('Sabrina Carpenter');

      const cards = Array.from(element.querySelectorAll<HTMLElement>('[data-testid="pool-card"]'));
      expect(cards.filter(c => c.style.background.includes('--bg-inactive'))).toHaveLength(1);
    });

    it('désactiver un morceau relit le pool, sans rien muter localement', async () => {
      const used = poolTrack({ id: 5, deezerTrackId: 55, usageCount: 2 });
      const { openDetail, detailButton, fixture } = await render({ tracks: [used], wide: false });
      await openDetail('Artiste');

      detailButton('detail-toggle-disabled')!.click();
      await fixture.whenStable();
      await flushMicrotasks();

      expect(api.setTrackDisabled).toHaveBeenCalledWith(5, true);
      expect(api.listTracks).toHaveBeenCalledTimes(2);
    });
  });

  describe('pool général sur PC : actions de la ligne', () => {
    it('un clic sur la ligne n\'ouvre aucune feuille, et le nom de l\'artiste n\'est pas un bouton', async () => {
      const { element, detect } = await render();

      element.querySelector<HTMLElement>('tbody tr')!.click();
      await detect();

      expect(element.querySelector('app-admin-detail')).toBeNull();
      expect(element.querySelector('[data-testid="open-track"]')).toBeNull();
      expect(router.navigate).not.toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { morceau: '1' } }));
    });

    it('un lien partagé ?morceau= ne rouvre pas de feuille sur PC : l\'adresse est nettoyée', async () => {
      const { element, detect } = await render({ query: { morceau: '3' } });
      await detect();

      expect(element.querySelector('app-admin-detail')).toBeNull();
      expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { morceau: null }, replaceUrl: true }));
    });

    it('« Désactiver » de la ligne relit le pool, sans rien muter localement ; un morceau jamais joué n\'en a pas (il se supprime)', async () => {
      const used = poolTrack({ id: 5, deezerTrackId: 55, artist: 'Utilisé', usageCount: 2 });
      const fresh = poolTrack({ id: 6, deezerTrackId: 66, artist: 'Neuf' });
      const { element, fixture } = await render({ tracks: [used, fresh] });

      const buttons = element.querySelectorAll<HTMLButtonElement>('[data-testid="toggle-disabled-track"]');
      expect(buttons).toHaveLength(1);
      buttons[0].click();
      await fixture.whenStable();
      await flushMicrotasks();

      expect(api.setTrackDisabled).toHaveBeenCalledWith(5, true);
      expect(api.listTracks).toHaveBeenCalledTimes(2);
    });

    it('le morceau du défi du jour n\'a pas de « Désactiver » actif', async () => {
      const { element } = await render({ tracks: [eminem] });

      expect(element.querySelector<HTMLButtonElement>('[data-testid="toggle-disabled-track"]')!.disabled).toBe(true);
    });

    it('le menu « ⋯ » revérifie l\'extrait de ce seul morceau', async () => {
      const { openRowMenu, fixture } = await render();
      await openRowMenu('Sabrina Carpenter');

      document.querySelector<HTMLButtonElement>('[data-testid="row-recheck"]')!.click();
      await fixture.whenStable();
      await flushMicrotasks();

      expect(api.recheckPreviews).toHaveBeenCalledWith([2]);
    });

    it('le menu « ⋯ » impose ce seul morceau pour demain, sans toucher à la sélection', async () => {
      const state = { date: '2026-12-05', required: 5, generated: false, trackIds: [] as number[], replacedToday: 0 };
      const { pool, openRowMenu, fixture, detect } = await render({
        forcedApi: {
          get: vi.fn(async () => ({ ...state })),
          set: vi.fn(async (ids: readonly number[]) => { state.trackIds = [...ids]; }),
        },
      });
      pool.toggleSelection(3);
      await detect();
      await openRowMenu('Sabrina Carpenter');

      document.querySelector<HTMLButtonElement>('[data-testid="row-force"]')!.click();
      await fixture.whenStable();
      await flushMicrotasks();

      expect(forcedApi.set).toHaveBeenCalledWith([2]);
      expect(pool.selectedIds()).toEqual([3]);
    });

    it('le menu « ⋯ » grise « Imposer pour demain » pour un morceau en cooldown, avec sa raison', async () => {
      const cooling = poolTrack({ id: 9, deezerTrackId: 99, usageCount: 1, unlockDate: '2999-01-01' });
      const { openRowMenu } = await render({ tracks: [cooling] });
      await openRowMenu('Artiste');

      expect(document.querySelector<HTMLButtonElement>('[data-testid="row-force"]')!.disabled).toBe(true);
      expect(document.querySelector('[data-testid="row-force-hint"]')?.textContent).toContain('notDrawable');
    });

    it('le menu « ⋯ » ouvre « Remplacer » pour un extrait manquant, avec l\'injecteur de la page', async () => {
      const missing = poolTrack({ id: 5, deezerTrackId: 15, artist: 'Queen', title: 'Under Pressure', preview: 'missing' });
      const { fixture, openRowMenu } = await render({ tracks: [missing] });
      await openRowMenu('Queen');

      document.querySelector<HTMLButtonElement>('[data-testid="row-replace"]')!.click();

      const [dialog, options] = modal.open.mock.calls[0];
      expect(dialog).toBe(ReplaceTrackDialog);
      expect(options.data).toEqual(expect.objectContaining({ id: 5 }));
      expect(options.injector.get(PoolStore)).toBe(fixture.debugElement.injector.get(PoolStore));
    });

    it('le menu « ⋯ » n\'a pas « Remplacer » quand l\'extrait est là', async () => {
      const { openRowMenu } = await render({ tracks: [sabrina] });
      await openRowMenu('Sabrina Carpenter');

      expect(document.querySelector('[data-testid="row-replace"]')).toBeNull();
    });
  });

  describe('compteurs filtres', () => {
    it('« désactivés » ne garde que les morceaux désactivés, « tous » les rend', async () => {
      const off = poolTrack({ id: 5, deezerTrackId: 55, artist: 'Off', usageCount: 2, isDisabled: true });
      const { element, pool, detect } = await render({ tracks: [eminem, sabrina, off] });
      const counter = (id: string) => element.querySelector<HTMLButtonElement>(`[data-testid="${id}"]`)!;

      counter('count-filter-disabled').click();
      await detect();
      expect(pool.filters().status).toBe('disabled');
      expect(pool.filtered().map(t => t.id)).toEqual([5]);
      expect(counter('count-filter-disabled').getAttribute('aria-pressed')).toBe('true');

      counter('count-filter-all').click();
      await detect();
      expect(pool.filters().status).toBe('all');
      expect(pool.filtered()).toHaveLength(3);
    });

    it('« sans extrait » filtre sur les extraits manquants', async () => {
      const missing = poolTrack({ id: 5, deezerTrackId: 55, artist: 'Queen', preview: 'missing' });
      const { element, pool, detect } = await render({ tracks: [eminem, missing] });

      element.querySelector<HTMLButtonElement>('[data-testid="count-filter-missing"]')!.click();
      await detect();

      expect(pool.filters().preview).toBe('missing');
      expect(pool.filtered().map(t => t.id)).toEqual([5]);
    });
  });

  describe('fenêtres', () => {
    it('ouvre l\'écoute, le renommage et la suppression avec l\'injecteur de la page', async () => {
      const { fixture, openDetail, detailButton } = await render({ wide: false });
      await openDetail('Sabrina Carpenter');

      detailButton('detail-listen')!.click();
      detailButton('detail-edit')!.click();
      detailButton('detail-delete')!.click();

      const [listen, edit, remove] = modal.open.mock.calls;
      expect(listen[0]).toBe(PreviewTrackDialog);
      expect(edit[0]).toBe(EditTrackDialog);
      expect(remove[0]).toBe(DeleteTrackDialog);
      expect(edit[1].data).toEqual(expect.objectContaining({ id: 2 }));
      expect(remove[1].data).toEqual([expect.objectContaining({ id: 2 })]);
      // L'extrait d'un morceau du pool est redemandé à Deezer à l'ouverture de la fenêtre.
      expect(listen[1].data).toEqual(expect.objectContaining({ artist: 'Sabrina Carpenter' }));
      await listen[1].data.loadPreviewUrl();
      expect(api.findPreviewUrl).toHaveBeenCalledWith(expect.objectContaining({ id: 2 }));
      // Les fenêtres retrouvent les stores de la page : leur injecteur est celui de la page.
      const store = fixture.debugElement.injector.get(PoolStore);
      for (const [, options] of modal.open.mock.calls) expect(options.injector.get(PoolStore)).toBe(store);
    });

    it('ouvre « Remplacer par une version avec extrait » pour un morceau manquant, avec l\'injecteur de la page', async () => {
      const missing = poolTrack({ id: 5, deezerTrackId: 15, artist: 'Queen', title: 'Under Pressure', preview: 'missing' });
      const { fixture, openDetail, detailButton } = await render({ tracks: [missing], wide: false });
      await openDetail('Queen');

      detailButton('detail-replace')!.click();

      const [dialog, options] = modal.open.mock.calls[0];
      expect(dialog).toBe(ReplaceTrackDialog);
      expect(options.data).toEqual(expect.objectContaining({ id: 5 }));
      expect(options.injector.get(PoolStore)).toBe(fixture.debugElement.injector.get(PoolStore));
    });

    it('le ▶ d\'un résultat Deezer ouvre la fenêtre d\'écoute avec ce résultat, sans rien jouer dans le panneau', async () => {
      const { click, search, player, detect } = await render({
        api: { searchDeezer: vi.fn(async () => [deezerResult()]) },
      });
      click(b => b.textContent?.includes('admin.pool.add') ?? false);
      search.setQuery('E2E Track');
      await vi.waitFor(() => expect(search.results()).toHaveLength(1), { timeout: 3000 }); // plus que le débounce de la recherche (SEARCH_DEBOUNCE_MS, en temps réel), moins que le délai du test
      await detect();

      click(b => b.closest('app-search-panel') !== null && b.textContent?.trim() === '▶');

      const [[dialog, options]] = modal.open.mock.calls;
      expect(dialog).toBe(PreviewTrackDialog);
      expect(options.data).toEqual(deezerResult());
      expect(options.injector.get(AudioPreviewPlayer)).toBe(player);
      expect(player.url()).toBeNull();
    });

    it('supprime la sélection par le menu « Actions »', async () => {
      const { pool, click, detect, openActions } = await render();
      pool.toggleSelection(2);
      pool.toggleSelection(3);
      await detect();
      await openActions();

      click(b => b.textContent?.includes('admin.pool.delete') ?? false);

      expect(modal.open).toHaveBeenCalledTimes(1);
      expect(modal.open.mock.calls[0][1].data.map((t: PoolTrack) => t.id)).toEqual([2, 3]);
    });

    it('revérifie la sélection par le menu « Actions », et affiche le bilan', async () => {
      const { pool, element, click, detect, openActions } = await render();
      pool.toggleSelection(2);
      pool.toggleSelection(3);
      await detect();
      await openActions();

      click(b => b.getAttribute('data-testid') === 'recheck-selection');
      await flushMicrotasks();
      await detect();

      expect(api.recheckPreviews).toHaveBeenCalledWith([2, 3]);
      expect(element.querySelector('[data-testid="recheck-summary"]')).not.toBeNull();
    });

    it('ne supprime pas une sélection qui contient un morceau utilisé', async () => {
      const { pool, element, detect, openActions } = await render();
      pool.toggleSelection(1);
      pool.toggleSelection(2);
      await detect();
      await openActions();

      const button = Array.from(document.body.querySelectorAll('button')).find(b => b.textContent?.includes('admin.pool.delete'))!;
      expect(button.disabled).toBe(true);
      button.click();
      expect(modal.open).not.toHaveBeenCalled();
    });
  });

  describe("effectifs, tout cocher et menu d'actions", () => {
    it('affiche la tuile des jouables et des tirables, seulement dans la vue générale', async () => {
      const { element, pool, detect } = await render();

      expect(element.querySelector('[data-testid="summary-playable"]')?.textContent?.trim()).toBe('3');
      pool.setView('daily');
      await detect();
      expect(element.querySelector('[data-testid="pool-summary"]')).toBeNull();
    });

    it("« Tout cocher » de l'en-tête coche la page, et le menu « Actions » s'ouvre avec le nombre ; sans rien de coché il est grisé, et aucune barre ne flotte", async () => {
      const { element, pool, detect } = await render();
      const menu = () => element.querySelector<HTMLButtonElement>('[data-testid="actions-menu"]')!;
      expect(menu().disabled).toBe(true);

      element.querySelector<HTMLInputElement>('[data-testid="check-page"]')!.click();
      await detect();

      expect(pool.selectedIds()).toHaveLength(3);
      expect(menu().disabled).toBe(false);
      expect(menu().textContent).toContain('admin.pool.actionsMenu.button');
      expect(element.querySelector('[data-testid="selection-bar"]')).toBeNull();
    });

    it('« Tout déselectionner » du menu vide la sélection et grise le menu', async () => {
      const { element, pool, click, detect, openActions } = await render();
      pool.toggleSelection(2);
      await detect();
      await openActions();

      click(b => b.getAttribute('data-testid') === 'deselect-all');
      await detect();

      expect(pool.selectedIds()).toEqual([]);
      expect(element.querySelector<HTMLButtonElement>('[data-testid="actions-menu"]')!.disabled).toBe(true);
      expect(document.querySelector('[data-testid="actions-menu-panel"]')).toBeNull();
    });
  });

  describe('morceaux imposés pour demain', () => {
    it('« Imposer pour demain » envoie la sélection, la vide, et la bande des imposés se montre', async () => {
      const state = { date: '2026-12-05', required: 5, generated: false, trackIds: [] as number[], replacedToday: 0 };
      const { element, pool, click, detect, openActions } = await render({
        forcedApi: {
          get: vi.fn(async () => ({ ...state })),
          set: vi.fn(async (ids: readonly number[]) => { state.trackIds = [...ids]; }),
        },
      });
      pool.toggleSelection(2);
      pool.toggleSelection(3);
      await detect();
      await openActions();

      click(b => b.getAttribute('data-testid') === 'force-selection');
      await detect();
      await detect();

      expect(forcedApi.set).toHaveBeenCalledWith([2, 3]);
      expect(pool.selectedIds()).toEqual([]);
      expect(element.querySelectorAll('[data-testid="forced-item"]')).toHaveLength(2);
    });

    it('grise « Imposer pour demain » pour un morceau en cooldown', async () => {
      const cooling = poolTrack({ id: 9, deezerTrackId: 99, usageCount: 1, unlockDate: '2999-01-01' });
      const { element, pool, detect, openActions } = await render({ tracks: [cooling] });
      pool.toggleSelection(9);
      await detect();
      await openActions();

      expect(document.querySelector<HTMLButtonElement>('[data-testid="force-selection"]')!.disabled).toBe(true);
      expect(document.querySelector('[data-testid="force-hint"]')?.textContent).toContain('notDrawable');
    });

    it('sans état lu (échec), le bouton n\'est pas proposé', async () => {
      const { element, pool, detect, openActions } = await render({ forcedApi: { get: vi.fn(() => Promise.reject(new Error('x'))) } });
      pool.toggleSelection(2);
      await detect();
      await openActions();

      expect(document.querySelector('[data-testid="force-selection"]')).toBeNull();
    });
  });

  describe('désactivation', () => {
    it('montre pourquoi une désactivation est refusée, puis l\'efface seule', async () => {
      const used = poolTrack({ id: 5, deezerTrackId: 55, usageCount: 2 });
      const { fixture, element, openDetail, detailButton } = await render({
        tracks: [used], wide: false,
        api: { setTrackDisabled: vi.fn(async () => Promise.reject(problem(409, 'catalogue.track_in_today_challenge'))) },
      });
      await openDetail('Artiste');
      vi.useFakeTimers();
      try {
        detailButton('detail-toggle-disabled')!.click();
        await vi.advanceTimersByTimeAsync(0);
        fixture.detectChanges();
        expect(element.querySelector('[role="alert"]')?.textContent).toContain('admin.pool.disableInTodayError');

        await vi.advanceTimersByTimeAsync(4000);
        fixture.detectChanges();
        expect(element.querySelector('[role="alert"]')).toBeNull();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});

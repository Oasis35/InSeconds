import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { CHALLENGE, FakePlaylistsApi, IMPORT, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { MyPlaylist } from '../../domain/my-playlists';
import { PlaylistImport } from '../../domain/imports';
import { HOME_RECENT_COUNT } from './playlists-home-entry.component';
import { AddPlaylistSheetComponent } from '../add-playlist-sheet/add-playlist-sheet.component';
import { PlaylistLauncher } from '../launch/playlist-launcher';
import { PlaylistsHomeEntryComponent } from './playlists-home-entry.component';

describe('PlaylistsHomeEntryComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });
  const make = (n: number): MyPlaylist => ({ code: `C${n}`, title: `Playlist ${n}`, coverUrl: null, kind: 'deezer', lastActivityAt: new Date(2026, 10, 30 - n), announcedTracks: null, gone: false });

  let api: FakePlaylistsApi;
  let navigate: ReturnType<typeof vi.spyOn>;

  let openSheet: ReturnType<typeof vi.fn>;
  let sheetResult: 'queued' | undefined;

  function render(permissions: string[] | null, playlists: MyPlaylist[] | null = [], imports: PlaylistImport[] = []) {
    api = new FakePlaylistsApi();
    openSheet = vi.fn(() => ({ closed: of(sheetResult) }));
    sheetResult = undefined;
    api.mineOutcome = playlists;
    api.mineImports = imports;
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideRouter([]), { provide: ModalService, useValue: { open: () => ({ closed: of(true) }), openSheet } }],
    });
    // La tuile embarque son propre client d'API : on met le faux à sa place.
    TestBed.overrideComponent(PlaylistsHomeEntryComponent, { set: { providers: [provideFakePlaylistsApi(api), PlaylistLauncher] } });
    if (permissions) TestBed.inject(SessionStore).signedIn(player(permissions));
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PlaylistsHomeEntryComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    return { el, fixture, settle, openSheet };
  }

  it('une playlist en préparation est dans la bande, relue toutes les 3 s jusqu\'à ce qu\'elle soit prête', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const { el, fixture } = render(['playlists.access'], [], [IMPORT]);
      const settle = async () => { await vi.advanceTimersByTimeAsync(0); fixture.detectChanges(); };
      await settle();

      expect(el.querySelector('[data-testid="import-card-meta"]')?.textContent).toContain('38 / 100');
      expect(el.querySelector('[data-testid="playlists-tile-line"]')?.textContent).toContain('playlists.import.tileLine');
      expect(el.querySelector('[data-testid="playlists-tile-slots"]')).toBeNull();

      api.mineImports = [];
      api.mineOutcome = [make(1)];
      await vi.advanceTimersByTimeAsync(3000);
      await settle();

      expect(el.querySelector('[data-testid="import-card"]')).toBeNull();
      expect(el.querySelector('[data-testid="cover-play"]')).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un panneau fermé sur une mise en préparation fait relire la liste', async () => {
    const { el, settle } = render(['playlists.access'], [make(1)]);
    await settle();
    sheetResult = 'queued';

    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-add"]')!.click();
    await settle();

    expect(api.mineCalls).toBe(2);
  });

  it('garde la tuile quand la relecture du battement échoue', async () => {
    const { el, settle } = render(['playlists.access'], [make(1)]);
    await settle();
    api.mineOutcome = null;
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.mineCalls).toBe(2);
    expect(el.querySelector('[data-testid="playlists-tile-recent"]')).not.toBeNull();
  });

  it('montre la tuile à un compte qui y a accès, avec des ronds « + » qui ouvrent le panneau du lien, composition à la main comprise', async () => {
    const { el, settle, openSheet } = render(['playlists.access']);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
    expect(el.querySelectorAll('[data-testid="playlists-tile-slot"]')).toHaveLength(4);
    expect(el.querySelector('[data-testid="playlists-tile-recent"]')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-paste"]')!.click();

    expect(openSheet).toHaveBeenCalledWith(AddPlaylistSheetComponent, expect.objectContaining({ data: { offerCompose: true, appleMusicOpen: false } }));
  });

  it('avec des playlists, « Ajouter » ouvre le même panneau, sans la composition à la main', async () => {
    const { el, settle, openSheet } = render(['playlists.access'], [make(1)]);
    await settle();

    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-add"]')!.click();

    expect(openSheet).toHaveBeenCalledWith(AddPlaylistSheetComponent, expect.objectContaining({ data: { offerCompose: false, appleMusicOpen: false } }));
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).toBeNull();
  });

  it('montre une pochette par playlist (la plus récente d\'abord), un toucher tire 5 autres et ouvre le jeu', async () => {
    const { el, settle } = render(['playlists.access'], [make(1), make(2), make(3)]);
    await settle();

    const titles = Array.from(el.querySelectorAll('[data-testid="cover-title"]')).map(t => t.textContent?.trim());
    expect(titles).toEqual(['Playlist 1', 'Playlist 2', 'Playlist 3']);
    expect(el.querySelector('[data-testid="playlists-tile-all"]')?.getAttribute('href')).toBe('/playlists/new');
    // Le champ n'est jamais dans la tuile : « Ajouter » ouvre le panneau.
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-add"]')).not.toBeNull();

    el.querySelector<HTMLElement>('[data-testid="cover-play"]')!.click();
    await settle();

    expect(api.calls).toEqual(['redraw:C1']);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('un toucher sur une playlist dont la liste n\'est plus gardée la remet en préparation, et la bande se relit', async () => {
    const { el, settle } = render(['playlists.access'], [make(1)]);
    await settle();
    api.redrawQueued = true;
    const reads = api.mineCalls;

    el.querySelector<HTMLElement>('[data-testid="cover-play"]')!.click();
    await settle();

    expect(api.mineCalls).toBe(reads + 1);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('la tuile n\'a jamais de tube ambre : le défi, puis son résultat, gardent le focus', async () => {
    const { el, settle } = render(['playlists.access'], [make(1), make(2)]);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')?.classList.contains('tube-amber')).toBe(false);
    expect(el.querySelectorAll('[data-testid="playlists-tile-recent"] [data-testid="cover-play"]')).toHaveLength(2);
  });

  it('finit la bande par le rond « Ajouter », qui ouvre le panneau et remplace la ligne du bas dès que la section le montre sans défiler', async () => {
    const { el, settle, openSheet } = render(['playlists.access'], [make(1), make(2)]);
    await settle();

    const circle = el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-recent"] > [data-testid="playlists-tile-add-circle"]')!;
    expect(circle.textContent).toContain('playlists.tile.add');
    expect(circle.classList.contains('@min-[244px]:block')).toBe(true);
    expect(el.querySelector('[data-testid="playlists-tile-add"]')!.classList.contains('@min-[244px]:hidden')).toBe(true);
    circle.click();

    expect(openSheet).toHaveBeenCalledWith(AddPlaylistSheetComponent, expect.objectContaining({ data: { offerCompose: false, appleMusicOpen: false } }));
  });

  it('avec plus de quatre playlists, pas de rond : « Ajouter » reste sur la ligne sous la bande', async () => {
    const { el, settle } = render(['playlists.access'], Array.from({ length: 5 }, (_, i) => make(i + 1)));
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-add-circle"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-add"]')!.className).not.toContain('hidden');
  });

  it('la bande ne montre que les plus récentes, « Voir tout » les compte toutes', async () => {
    const { el, settle } = render(['playlists.access'], Array.from({ length: 10 }, (_, i) => make(i + 1)));
    await settle();

    expect(el.querySelectorAll('[data-testid="cover-play"]')).toHaveLength(HOME_RECENT_COUNT);
    expect(el.querySelector('[data-testid="block-tile-value"]')?.textContent).toBe('10');
    expect(el.querySelector('[data-testid="playlists-tile-line"]')?.textContent).toBe('playlists.tile.latest');
    expect(el.querySelector('[data-testid="playlists-tile-all"]')?.getAttribute('href')).toBe('/playlists/new');
  });

  it('garde sa place, vide, pendant la lecture de « Tes playlists », puis la remplace par la tuile', async () => {
    const { el, settle } = render(['playlists.access'], [make(1)]);

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
  });

  it('une lecture de « Tes playlists » en échec rend quand même la tuile (les ronds « + » suffisent)', async () => {
    const { el, settle } = render(['playlists.access'], null);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-paste"]')).not.toBeNull();
  });

  it('ne montre rien à un compte sans accès, ni ne lit ses playlists', async () => {
    const { el, settle } = render(['catalogue.contribute']);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
    expect(api.mineCalls).toBe(0);
  });

  it('ne montre rien à un visiteur sans identité', () => {
    expect(render(null).el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
  });
});

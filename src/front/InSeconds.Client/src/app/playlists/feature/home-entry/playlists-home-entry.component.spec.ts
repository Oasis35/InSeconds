import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { CHALLENGE, FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { MyPlaylist } from '../../domain/my-playlists';
import { PlaylistLauncher } from '../launch/playlist-launcher';
import { PlaylistsHomeEntryComponent } from './playlists-home-entry.component';

describe('PlaylistsHomeEntryComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });
  const make = (n: number): MyPlaylist => ({ code: `C${n}`, title: `Playlist ${n}`, coverUrl: null, kind: 'deezer', lastActivityAt: new Date(2026, 10, 30 - n), announcedTracks: null, truncatedAt: null, gone: false });

  afterEach(() => {
    // Le presse-papiers simulé par un test ne doit pas gêner les suivants (ni les specs du service de copie).
    Reflect.deleteProperty(window.navigator, 'clipboard');
  });

  let api: FakePlaylistsApi;
  let navigate: ReturnType<typeof vi.spyOn>;

  function render(permissions: string[] | null, playlists: MyPlaylist[] | null = []) {
    api = new FakePlaylistsApi();
    api.mineOutcome = playlists;
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideRouter([]), { provide: ModalService, useValue: { open: () => ({ closed: of(true) }) } }],
    });
    // La tuile embarque son propre client d'API : on met le faux à sa place.
    TestBed.overrideComponent(PlaylistsHomeEntryComponent, { set: { providers: [provideFakePlaylistsApi(api), PlaylistLauncher] } });
    if (permissions) TestBed.inject(SessionStore).signedIn(player(permissions));
    navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PlaylistsHomeEntryComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const type = async (value: string) => {
      await settle();
      const input = el.querySelector<HTMLInputElement>('[data-testid="playlists-tile-input"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const submit = async () => { el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-submit"]')!.click(); await settle(); };
    return { el, settle, type, submit };
  }

  it('relit « Tes playlists » au retour sur l\'accueil après une pause, et garde la liste quand une relecture échoue', async () => {
    const { el, settle } = render(['players.tester'], [make(1)]);
    await settle();
    expect(api.mineCalls).toBe(1);
    const base = Date.now();

    // Vingt secondes plus tard, le joueur revient sur l'onglet : la liste se relit.
    vi.spyOn(Date, 'now').mockReturnValue(base + 20_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.mineCalls).toBe(2);

    // Une relecture qui échoue ne vide pas la tuile.
    api.mineOutcome = null;
    vi.spyOn(Date, 'now').mockReturnValue(base + 40_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.mineCalls).toBe(3);
    expect(el.querySelector('[data-testid="playlists-tile-recent"]')).not.toBeNull();
  });

  it('montre la tuile à un testeur, avec le champ pour coller un lien', async () => {
    const { el, settle } = render(['players.tester']);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-submit"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-recent"]')).toBeNull();
  });

  it('un lien tapé fait apparaître « Jouer », qui crée le défi et ouvre le jeu en démarrage direct', async () => {
    const { type, submit } = render(['players.tester']);
    api.outcomes = [{ kind: 'ok', challenge: CHALLENGE }];
    await type('https://link.deezer.com/s/3xK9');

    await submit();

    expect(api.calls).toEqual(['create:https://link.deezer.com/s/3xK9']);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('un défi qui demande un choix (petite playlist) mène à l\'écran du défi prêt, avec le défi', async () => {
    const { type, submit } = render(['players.tester']);
    const small = { ...CHALLENGE, smallPlaylist: true };
    api.outcomes = [{ kind: 'ok', challenge: small }];
    await type('https://link.deezer.com/s/3xK9');

    await submit();

    expect(navigate).toHaveBeenCalledWith(['/playlists/new'], { state: { challenge: small } });
  });

  it('un refus est dit sous le champ et le texte reste', async () => {
    const { el, type, submit } = render(['players.tester']);
    api.outcomes = [{ kind: 'playlist_not_found' }];
    await type('https://link.deezer.com/s/3xK9');

    await submit();

    expect(el.querySelector('[data-testid="playlists-tile-error"]')?.textContent?.trim()).toBe('errors.playlists.playlist_not_found');
    expect(el.querySelector<HTMLInputElement>('[data-testid="playlists-tile-input"]')!.value).toBe('https://link.deezer.com/s/3xK9');
  });

  it('propose de rejouer les deux dernières playlists, ▶ tire 5 autres et ouvre le jeu', async () => {
    const { el, settle } = render(['players.tester'], [make(1), make(2), make(3)]);
    await settle();

    const titles = Array.from(el.querySelectorAll('[data-testid="row-title"]')).map(t => t.textContent?.trim());
    expect(titles).toEqual(['Playlist 1', 'Playlist 2']);
    expect(el.querySelector('[data-testid="playlists-tile-all"]')?.getAttribute('href')).toBe('/playlists/new');
    // Avec des playlists, le champ n'est pas là : une ligne « Ajouter une playlist » l'ouvre.
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-add"]')).not.toBeNull();

    el.querySelector<HTMLElement>('[data-testid="row-play"]')!.click();
    await settle();

    expect(api.calls).toEqual(['redraw:C1']);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('tous les ▶ sont en contour ambre et la tuile n\'a jamais de tube ambre : le défi, puis son résultat, gardent le focus', async () => {
    const { el, settle } = render(['players.tester'], [make(1), make(2)]);
    await settle();

    const plays = Array.from(el.querySelectorAll<HTMLElement>('[data-testid="row-play"]'));
    expect(plays.map(p => p.style.border.includes('var(--color-accent-3)'))).toEqual([true, true]);
    expect(plays.map(p => p.style.background.includes('var(--color-accent-3)'))).toEqual([false, false]);
    expect(el.querySelector('[data-testid="playlists-tile"]')?.classList.contains('tube-amber')).toBe(false);
  });

  it('garde sa place, vide, pendant la lecture de « Tes playlists », puis la remplace par la tuile', async () => {
    const { el, settle } = render(['players.tester'], [make(1)]);

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
  });

  it('une lecture de « Tes playlists » en échec rend quand même la tuile (le champ suffit)', async () => {
    const { el, settle } = render(['players.tester'], null);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).not.toBeNull();
  });

  it('« Ajouter une playlist » ouvre le champ sur place, rempli d\'un lien copié, et « Annuler » le referme', async () => {
    Object.defineProperty(window.navigator, 'clipboard', { value: { readText: () => Promise.resolve('https://link.deezer.com/s/3xK9') }, configurable: true });
    const { el, settle } = render(['players.tester'], [make(1)]);
    await settle();

    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-add"]')!.click();
    await settle();
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-add"]')).toBeNull();
    expect(el.querySelector<HTMLInputElement>('[data-testid="playlists-tile-input"]')!.value).toBe('https://link.deezer.com/s/3xK9');
    expect(el.querySelector('[data-testid="playlists-tile-submit"]')).not.toBeNull();

    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-cancel"]')!.click();
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-add"]')).not.toBeNull();
    // Le texte ne survit pas à « Annuler » : rouvert avec un presse-papiers vide, le champ est vide.
    Object.defineProperty(window.navigator, 'clipboard', { value: { readText: () => Promise.resolve('') }, configurable: true });
    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-add"]')!.click();
    await settle();
    await settle();
    expect(el.querySelector<HTMLInputElement>('[data-testid="playlists-tile-input"]')!.value).toBe('');
  });

  it('ne montre rien à un compte sans le droit testeur, ni ne lit ses playlists', async () => {
    const { el, settle } = render(['catalogue.contribute']);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
    expect(api.mineCalls).toBe(0);
  });

  it('ne montre rien à un visiteur sans identité', () => {
    expect(render(null).el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
  });
});

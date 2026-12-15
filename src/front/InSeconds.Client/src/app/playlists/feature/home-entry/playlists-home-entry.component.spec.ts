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

  let api: FakePlaylistsApi;
  let navigate: ReturnType<typeof vi.spyOn>;

  function render(permissions: string[] | null, playlists: MyPlaylist[] = []) {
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
      const input = el.querySelector<HTMLInputElement>('[data-testid="playlists-tile-input"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const submit = async () => { el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-submit"]')!.click(); await settle(); };
    return { el, settle, type, submit };
  }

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

    el.querySelector<HTMLElement>('[data-testid="row-play"]')!.click();
    await settle();

    expect(api.calls).toEqual(['redraw:C1']);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('avec deux playlists ou moins, pas de lien « Toutes mes playlists »', async () => {
    const { el, settle } = render(['players.tester'], [make(1), make(2)]);
    await settle();

    expect(el.querySelectorAll('[data-testid="row-title"]')).toHaveLength(2);
    expect(el.querySelector('[data-testid="playlists-tile-all"]')).toBeNull();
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

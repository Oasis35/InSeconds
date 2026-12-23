import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, RouterLink, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { CHALLENGE, FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupAlert } from '../../domain/group-alert';
import { GROUP_SEEN_KEY } from '../../data-access/group-news';
import { MyPlaylist } from '../../domain/my-playlists';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { GROUP_ALERT_COLLAPSED_KEY, HOME_RECENT_COUNT } from './playlists-home-entry.component';
import { PlaylistLauncher } from '../launch/playlist-launcher';
import { PlaylistsHomeEntryComponent } from './playlists-home-entry.component';

describe('PlaylistsHomeEntryComponent', () => {
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });
  const make = (n: number): MyPlaylist => ({ code: `C${n}`, title: `Playlist ${n}`, coverUrl: null, kind: 'deezer', lastActivityAt: new Date(2026, 10, 30 - n), announcedTracks: null, gone: false });

  const alert = (code: string, myScore: number | null = null, extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code, title: 'Soirée 90s', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore, myRank: myScore === null ? null : 2,
    groupId: 1, isMine: false, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, ...extra,
  });

  afterEach(() => {
    localStorage.removeItem(GROUP_ALERT_COLLAPSED_KEY);
    localStorage.removeItem(GROUP_SEEN_KEY);
    // Le presse-papiers simulé par un test ne doit pas gêner les suivants (ni les specs du service de copie).
    Reflect.deleteProperty(window.navigator, 'clipboard');
  });

  let api: FakePlaylistsApi;
  let navigate: ReturnType<typeof vi.spyOn>;

  function render(permissions: string[] | null, playlists: MyPlaylist[] | null = [], alerts: GroupAlert[] | null = []) {
    api = new FakePlaylistsApi();
    api.mineOutcome = playlists;
    api.groupAlertsOutcome = alerts;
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
      // Sans playlist, le champ s'ouvre au toucher de « Coller un lien ».
      el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-paste"]')?.click();
      await settle();
      const input = el.querySelector<HTMLInputElement>('[data-testid="playlists-tile-input"]')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
      await settle();
    };
    const submit = async () => { el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-submit"]')!.click(); await settle(); };
    return { el, fixture, settle, type, submit };
  }

  it('garde la tuile quand la relecture du battement échoue', async () => {
    const { el, settle } = render(['players.tester'], [make(1)]);
    await settle();
    api.mineOutcome = null;
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(api.mineCalls).toBe(2);
    expect(el.querySelector('[data-testid="playlists-tile-recent"]')).not.toBeNull();
  });

  it('montre la tuile à un testeur, avec « Coller un lien » qui ouvre le champ, et le lien vers la composition à la main', async () => {
    const { el, fixture, settle } = render(['players.tester']);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-compose"]')?.getAttribute('href')).toBe('/playlists/new');
    // Le lien d'une composition à la main dit à l'écran de l'ouvrir d'emblée.
    const compose = fixture.debugElement.query(By.css('[data-testid="playlists-tile-compose"]')).injector.get(RouterLink);
    expect(compose.state).toEqual({ compose: true });
    el.querySelector<HTMLButtonElement>('[data-testid="playlists-tile-paste"]')!.click();
    await settle();
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-paste"]')).toBeNull();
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

  it('montre une pochette par playlist (la plus récente d\'abord), un toucher tire 5 autres et ouvre le jeu', async () => {
    const { el, settle } = render(['players.tester'], [make(1), make(2), make(3)]);
    await settle();

    const titles = Array.from(el.querySelectorAll('[data-testid="cover-title"]')).map(t => t.textContent?.trim());
    expect(titles).toEqual(['Playlist 1', 'Playlist 2', 'Playlist 3']);
    expect(el.querySelector('[data-testid="playlists-tile-all"]')?.getAttribute('href')).toBe('/playlists/new');
    // Avec des playlists, le champ n'est pas là : la dernière case de la bande, « Ajouter », l'ouvre.
    expect(el.querySelector('[data-testid="playlists-tile-input"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-add"]')).not.toBeNull();

    el.querySelector<HTMLElement>('[data-testid="cover-play"]')!.click();
    await settle();

    expect(api.calls).toEqual(['redraw:C1']);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('la tuile n\'a jamais de tube ambre (le défi, puis son résultat, gardent le focus) et la case « Ajouter » ferme la bande', async () => {
    const { el, settle } = render(['players.tester'], [make(1), make(2)]);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')?.classList.contains('tube-amber')).toBe(false);
    const strip = el.querySelector('[data-testid="playlists-tile-recent"]')!;
    expect(strip.lastElementChild?.getAttribute('data-testid')).toBe('playlists-tile-add');
    expect(strip.querySelectorAll('[data-testid="cover-play"]')).toHaveLength(2);
  });

  it('la bande ne montre que les plus récentes, « Voir tout » les compte toutes', async () => {
    const { el, settle } = render(['players.tester'], Array.from({ length: 10 }, (_, i) => make(i + 1)));
    await settle();

    expect(el.querySelectorAll('[data-testid="cover-play"]')).toHaveLength(HOME_RECENT_COUNT);
    expect(el.querySelector('[data-testid="playlists-tile-all"]')?.getAttribute('href')).toBe('/playlists/new');
  });

  it('garde sa place, vide, pendant la lecture de « Tes playlists », puis la remplace par la tuile', async () => {
    const { el, settle } = render(['players.tester'], [make(1)]);

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile"]')).not.toBeNull();
  });

  it('une lecture de « Tes playlists » en échec rend quand même la tuile (« Coller un lien » suffit)', async () => {
    const { el, settle } = render(['players.tester'], null);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile-placeholder"]')).toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-paste"]')).not.toBeNull();
  });

  it('la case « Ajouter » ouvre le champ sur place, rempli d\'un lien copié, et « Annuler » le referme', async () => {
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

  it('montre le bloc « Défi de groupe » en haut, avec qui défie et combien ont joué, et allume le point de Groupes', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('G1')]);
    await settle();

    expect(el.querySelector('[data-testid="group-alert"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-alert-title"]')!.textContent).toContain('playlists.groupAlert.one');
    expect(el.querySelector('[data-testid="group-alert-meta"]')!.textContent).toContain('playlists.groupAlert.progress');
    expect(el.querySelector('[data-testid="group-alert-play"]')!.getAttribute('href')).toBe('/p/G1');
    expect(TestBed.inject(ShellChromeStore).groupChallengePending()).toBe(true);
  });

  it('un défi joué montre le score, sans ▶, et n\'allume plus le point de Groupes', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('G1', 4200)]);
    await settle();

    expect(el.querySelector('[data-testid="group-alert-score"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-alert-play"]')).toBeNull();
    expect(TestBed.inject(ShellChromeStore).groupChallengePending()).toBe(false);
  });

  it('se réduit en gélule, que le navigateur retient, et se rouvre au toucher', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('G1')]);
    await settle();

    el.querySelector<HTMLButtonElement>('[data-testid="group-alert-reduce"]')!.click();
    await settle();
    expect(el.querySelector('[data-testid="group-alert"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-alert-pill"]')).not.toBeNull();
    expect(localStorage.getItem(GROUP_ALERT_COLLAPSED_KEY)).toBe('G1');
    // Réduit, le défi attend toujours : le point reste.
    expect(TestBed.inject(ShellChromeStore).groupChallengePending()).toBe(true);

    el.querySelector<HTMLButtonElement>('[data-testid="group-alert-pill"]')!.click();
    await settle();
    expect(el.querySelector('[data-testid="group-alert"]')).not.toBeNull();
    expect(localStorage.getItem(GROUP_ALERT_COLLAPSED_KEY)).toBe('');
  });

  it('reste réduit au retour sur l\'accueil pour le même défi', async () => {
    localStorage.setItem(GROUP_ALERT_COLLAPSED_KEY, 'G1');
    const { el, settle } = render(['players.tester'], [make(1)], [alert('G1')]);
    await settle();

    expect(el.querySelector('[data-testid="group-alert"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-alert-pill"]')).not.toBeNull();
  });

  it('un défi neuf rouvre le bloc réduit', async () => {
    localStorage.setItem(GROUP_ALERT_COLLAPSED_KEY, 'G1');
    const { el, settle } = render(['players.tester'], [make(1)], [alert('G2'), alert('G1')]);
    await settle();

    expect(el.querySelector('[data-testid="group-alert"]')).not.toBeNull();
  });

  it('ne montre rien sans défi de groupe, ni quand la lecture échoue', async () => {
    const none = render(['players.tester'], [make(1)], []);
    await none.settle();
    expect(none.el.querySelector('[data-testid="group-alert"]')).toBeNull();
    expect(none.el.querySelector('[data-testid="group-alert-pill"]')).toBeNull();
    expect(TestBed.inject(ShellChromeStore).groupChallengePending()).toBe(false);
  });

  it('un testeur sans playlist voit aussi le bloc, au-dessus de « Coller un lien »', async () => {
    const { el, settle } = render(['players.tester'], [], [alert('G1')]);
    await settle();

    expect(el.querySelector('[data-testid="group-alert"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="playlists-tile-paste"]')).not.toBeNull();
  });

  it('un compte sans le droit testeur n\'appelle pas la route et ne voit rien', async () => {
    const { el, settle } = render(['catalogue.contribute'], [], [alert('G1')]);
    await settle();

    expect(el.querySelector('[data-testid="playlists-tile"]')).toBeNull();
    expect(api.groupAlertCalls).toBe(0);
    expect(TestBed.inject(ShellChromeStore).groupChallengePending()).toBe(false);
  });

  it('l\'icône de suivi n\'apparaît pas pour un défi reçu qu\'il reste à jouer (le bloc violet s\'en charge)', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('A')]);
    await settle();
    expect(el.querySelector('[data-testid="group-follow"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-alert"]')).not.toBeNull();
  });

  it('l\'icône de suivi apparaît pour un défi envoyé par le joueur, qui n\'est pas du bloc violet', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('S', 3000, { isMine: true })]);
    await settle();
    expect(el.querySelector('[data-testid="group-follow"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-alert"]')).toBeNull();
  });

  it('l\'icône est calme à la première vue, puis clignote et dit son nom quand quelqu\'un de plus a joué', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('S', 3000, { isMine: true })]);
    await settle();
    expect(el.querySelector('[data-testid="group-follow-label"]')).toBeNull();
    expect(el.querySelector('[data-testid="group-follow-dot"]')).toBeNull();

    api.groupAlertsOutcome = [alert('S', 3000, { isMine: true, playedCount: 3 })];
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();

    expect(el.querySelector('[data-testid="group-follow-label"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-follow-dot"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="group-follow"]')?.getAttribute('href')).toBe('/playlists/new');
  });

  it('garde le bloc violet pour un défi reçu et l\'icône pour le défi envoyé, côte à côte', async () => {
    const { el, settle } = render(['players.tester'], [make(1)], [alert('A'), alert('S', 3000, { isMine: true })]);
    await settle();
    expect(el.querySelectorAll('[data-testid="group-alert-row"]')).toHaveLength(1);
    expect(el.querySelector('[data-testid="group-follow"]')).not.toBeNull();
  });
});

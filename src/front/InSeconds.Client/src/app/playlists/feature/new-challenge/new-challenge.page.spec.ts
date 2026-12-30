import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { ShareService } from '../../../core/share/share.service';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { signIn } from '../../../social/feature/testing/session';
import { CHALLENGE, FakePlaylistsApi, IMPORT, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { NewChallengePage } from './new-challenge.page';

describe('NewChallengePage', () => {
  let api: FakePlaylistsApi;
  let shared: string[];
  let opened: unknown[];
  let answer: boolean | undefined;

  /** Une petite playlist : le défi passe par l'écran « Défi prêt » (l'avertissement s'y trouve), alors qu'un défi sans réserve ouvre le jeu tout de suite. */
  const SMALL = { ...CHALLENGE, smallPlaylist: true };

  function render(who: 'account' | 'guest' = 'account', preset?: FakePlaylistsApi) {
    api = preset ?? new FakePlaylistsApi();
    if (!preset) api.outcomes = [{ kind: 'ok', challenge: SMALL }];
    shared = [];
    opened = [];
    answer = true;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), provideFakePlaylistsApi(api),
        { provide: ModalService, useValue: { open: (_c: unknown, options: { data: unknown }) => { opened.push(options.data); return { closed: of(answer) }; } } },
        { provide: ShareService, useValue: { share: (text: string) => { shared.push(text); return Promise.resolve('shared'); } } },
      ],
    });
    signIn(who);
    const fixture = TestBed.createComponent(NewChallengePage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const submit = async (text: string) => {
      await settle();
      const input = el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      el.querySelector<HTMLFormElement>('[data-testid="new-challenge"]')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const click = async (testid: string, index = 0) => { el.querySelectorAll<HTMLElement>(`[data-testid="${testid}"]`)[index].click(); await settle(); };
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    return { fixture, el, submit, click, settle, navigate };
  }

  const text = (el: HTMLElement, testid: string) => el.querySelector(`[data-testid="${testid}"]`)?.textContent?.trim();

  it('une playlist Spotify collée part en préparation : le champ se vide et sa ligne apparaît', async () => {
    const { el, submit, settle } = render();
    await settle();
    // Le champ est affiché avec le lien avant la validation, comme quand on le colle.
    const input = el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!;
    input.value = IMPORT.link;
    input.dispatchEvent(new Event('input'));
    await settle();
    api.mineImports = [IMPORT];

    await submit(IMPORT.link);

    expect(api.calls).toEqual([`import:${IMPORT.link}`]);
    expect(el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!.value).toBe('');
    expect(text(el, 'import-title')).toBe('Sons du week-end');
  });

  it('crée le défi sur le lien collé et montre le défi prêt : titre, image, morceaux vus', async () => {
    const { el, submit } = render();

    await submit('  https://link.deezer.com/s/3xK9  ');

    expect(api.calls).toEqual(['create:https://link.deezer.com/s/3xK9']);
    expect(text(el, 'challenge-title')).toBe('Road trip été 2019');
    expect(el.querySelector('[data-testid="playlist-cover"]')?.getAttribute('src')).toBe(CHALLENGE.coverUrl);
    expect(el.querySelector('[data-testid="new-challenge"]')).toBeNull();
  });

  it('un texte vide est refusé sans appel', async () => {
    const { el, submit } = render();

    await submit('   ');

    expect(api.calls).toEqual([]);
    expect(text(el, 'new-challenge-error')).toBe('errors.playlists.invalid_playlist');
  });

  it.each([
    ['playlist_not_found', 'errors.playlists.playlist_not_found'],
    ['deezer_unavailable', 'errors.playlists.deezer_unavailable'],
    ['limit_reached', 'errors.playlists.limit_reached'],
    ['not_allowed', 'errors.playlists.not_allowed'],
    ['too_many_requests', 'errors.common.too_many_requests'],
    ['error', 'playlists.create.failed'],
  ] as const)('« %s » : le message est montré et le texte collé reste dans le champ', async (kind, key) => {
    const { el, submit } = render();
    api.outcomes = [{ kind }];

    await submit('https://www.deezer.com/fr/playlist/9124038');

    expect(text(el, 'new-challenge-error')).toBe(key);
    expect(el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!.value).toBe('https://www.deezer.com/fr/playlist/9124038');
  });

  it('pendant la lecture chez Deezer, le champ et le bouton sont fermés', async () => {
    const { fixture, el, submit, settle } = render();
    await settle();
    let release!: () => void;
    api.hold = new Promise<void>(resolve => (release = resolve));

    const pending = submit('https://link.deezer.com/s/3xK9');
    await flushMicrotasks();
    fixture.detectChanges();

    expect(text(el, 'new-challenge-submit')).toBe('playlists.create.submitting');
    expect(el.querySelector<HTMLButtonElement>('[data-testid="new-challenge-submit"]')!.disabled).toBe(true);
    expect(el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!.disabled).toBe(true);
    release();
    await pending;
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="challenge-ready"]')).not.toBeNull();
  });

  it('pas assez de titres jouables : la barre remplace le bouton sans message d\'erreur, puis le défi se crée', async () => {
    const { fixture, el, submit, settle } = render();
    await settle();
    let release!: () => void;
    api.outcomes = [{ kind: 'not_enough_tracks' }, { kind: 'ok', challenge: SMALL }];
    api.prepareOutcomes = [{ kind: 'ok', left: 3, unavailable: false }, { kind: 'ok', left: 0, unavailable: false }];
    api.prepareHolds = [Promise.resolve(), new Promise<void>(resolve => (release = resolve))];

    const pending = submit('https://link.deezer.com/s/3xK9');
    await vi.waitFor(() => { fixture.detectChanges(); expect(el.querySelector('[data-testid="prepare-progress"]')).not.toBeNull(); });

    expect(el.querySelector('[data-testid="new-challenge-submit"]')).toBeNull();
    expect(el.querySelector('[data-testid="new-challenge-error"]')).toBeNull();
    release();
    await pending;
    await settle();
    expect(api.calls.map(call => call.split(':')[0])).toEqual(['create', 'prepare', 'prepare', 'create']);
    expect(el.querySelector('[data-testid="prepare-progress"]')).toBeNull();
    expect(el.querySelector('[data-testid="challenge-ready"]')).not.toBeNull();
  });

  it('« Envoyer à mes amis » partage le titre et le lien court /p/<code>', async () => {
    const { submit, click } = render();
    await submit('https://link.deezer.com/s/3xK9');

    await click('challenge-share');

    expect(shared).toHaveLength(1);
    expect(shared[0]).toContain('playlists.share.text');
    expect(shared[0]).toContain('/p/ABCD2345');
  });

  it('« Tirer 5 autres » prend un nouveau lien pour le même défi', async () => {
    const { el, submit, click } = render();
    await submit('https://link.deezer.com/s/3xK9');
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, code: 'WXYZ6789', seenTracks: 10 } }];

    await click('challenge-redraw');

    expect(api.calls).toEqual(['create:https://link.deezer.com/s/3xK9', 'redraw:ABCD2345']);
    expect(el.querySelector('[data-testid="challenge-ready"]')).not.toBeNull();
    // Le défi montré est le nouveau : son lien est celui qu'on envoie.
    await click('challenge-share');
    expect(shared[0]).toContain('/p/WXYZ6789');
  });

  it('« Tirer 5 autres » d\'une playlist qui repart en préparation ramène au formulaire et à « Tes playlists »', async () => {
    const { el, submit, click } = render();
    await submit('https://link.deezer.com/s/3xK9');
    api.redrawQueued = true;
    api.mineImports = [IMPORT];

    await click('challenge-redraw');

    expect(el.querySelector('[data-testid="challenge-ready"]')).toBeNull();
    expect(el.querySelectorAll('[data-testid="import-row"]')).toHaveLength(1);
    expect(text(el, 'new-challenge-queued')).toBe('playlists.create.redrawQueued');
  });

  it.each([false, true])('la puce et le champ ne nomment Apple Music que s\'il est ouvert (%s)', async open => {
    const preset = new FakePlaylistsApi();
    preset.appleMusicOpen = open;
    const { el, settle } = render('account', preset);
    await settle();

    expect(el.textContent!.includes('Apple Music')).toBe(open);
    expect(el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!.placeholder).toBe(open ? 'playlists.create.placeholderAppleMusic' : 'playlists.create.placeholder');
  });

  it('un nouveau tirage refusé garde le défi prêt et dit pourquoi', async () => {
    const { el, submit, click } = render();
    await submit('https://link.deezer.com/s/3xK9');
    api.outcomes = [{ kind: 'limit_reached' }];

    await click('challenge-redraw');

    expect(text(el, 'challenge-title')).toBe('Road trip été 2019');
    expect(text(el, 'challenge-error')).toBe('errors.playlists.limit_reached');
  });

  it('un défi sans réserve ouvre le jeu tout de suite, en démarrage direct, sans écran « Défi prêt »', async () => {
    const { el, submit, navigate } = render();
    api.outcomes = [{ kind: 'ok', challenge: CHALLENGE }];

    await submit('https://link.deezer.com/s/3xK9');

    expect(opened).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
    expect(el.querySelector('[data-testid="challenge-ready"]')).toBeNull();
  });

  it('« Jouer » du défi prêt ouvre le jeu en démarrage direct', async () => {
    const { submit, click, navigate } = render();
    await submit('https://link.deezer.com/s/3xK9');

    await click('challenge-play');

    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('une petite playlist le dit dans la carte, sans fenêtre : « Jouer » lance le jeu', async () => {
    const { el, submit, click, navigate } = render();
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, playableTracks: 12, smallPlaylist: true } }];
    await submit('https://link.deezer.com/s/3xK9');

    expect(el.querySelector('[data-testid="challenge-small"]')).not.toBeNull();
    await click('challenge-play');

    expect(opened).toEqual([]);
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('« Jouer » prévient d\'une playlist plus longue que le plafond de lecture, avec ce qu\'elle annonce et ce qui est lu', async () => {
    const { submit, click, navigate } = render();
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, playableTracks: 600, truncatedFrom: 1500, truncatedAt: 1200 } }];
    await submit('https://link.deezer.com/s/3xK9');
    answer = true;

    await click('challenge-play');
    await click('challenge-play');

    // Une fois par défi, pas à chaque tap.
    expect(opened).toEqual([{ announced: 1500, limit: 1200 }]);
    expect(navigate).toHaveBeenCalledTimes(2);
  });

  it('quand tout a été vu, « Ajoute une autre playlist » ramène au formulaire vide', async () => {
    const { el, submit, click } = render();
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, playableTracks: 12, seenTracks: 12, smallPlaylist: true } }];
    await submit('https://link.deezer.com/s/3xK9');

    await click('challenge-another');

    expect(el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!.value).toBe('');
  });

  it('un invité est invité à créer un compte, sans formulaire', () => {
    const { el } = render('guest');

    expect(el.querySelector('[data-testid="new-challenge-guest"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="new-challenge"]')).toBeNull();
  });

  it('« Ou compose-la à la main » ouvre la composition, qui ramène au défi prêt une fois créé', async () => {
    const { el, click, settle } = render();
    await settle();
    api.tracksOutcome = { kind: 'ok', hits: Array.from({ length: 5 }, (_, i) => ({ deezerTrackId: i + 1, artist: 'A', title: `T${i}`, previewUrl: 'https://cdn.dzcdn.net/x.mp3' })) };

    await click('new-challenge-compose');
    const input = el.querySelector<HTMLInputElement>('[data-testid="compose-query"]')!;
    input.value = 'daft';
    input.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    await settle();
    for (let i = 0; i < 5; i++) await click('compose-add');
    await click('compose-create');

    expect(api.calls).toContain('custom::1,2,3,4,5');
    expect(text(el, 'challenge-title')).toBe('Road trip été 2019');
  });

  describe('Tes playlists', () => {
    const MINE = [{ code: 'C1', title: 'Rock', coverUrl: null, kind: 'deezer' as const, lastActivityAt: new Date(), announcedTracks: null, gone: false }];

    it('sans playlist, le formulaire est là et rien d\'autre', async () => {
      const { el, settle } = render();
      await settle();

      expect(api.mineCalls).toBe(1);
      expect(el.querySelector('[data-testid="new-challenge"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="my-playlists"]')).toBeNull();
    });

    it('avec des playlists, le champ est toujours en haut et la liste dessous, sans « Ajouter » à déplier', async () => {
      api = new FakePlaylistsApi();
      api.mineOutcome = MINE;
      const { el, settle } = render('account', api);
      await settle();

      expect(el.querySelector('[data-testid="mine-add"]')).toBeNull();
      expect(el.querySelector('[data-testid="new-challenge"]')).not.toBeNull();
      expect(el.querySelector('[data-testid="my-playlists"]')).not.toBeNull();
    });

    it('relit la liste une seule fois quand le serveur a lancé des vérifications silencieuses', async () => {
      api = new FakePlaylistsApi();
      api.mineOutcome = MINE;
      api.mineRefreshing = 2;
      const realSetTimeout = globalThis.setTimeout;
      const reloads: (() => void)[] = [];
      vi.spyOn(globalThis, 'setTimeout').mockImplementation(((handler: () => void, delay?: number) => {
        if (delay === 4000) { reloads.push(handler); return 0 as unknown as ReturnType<typeof setTimeout>; }
        return realSetTimeout(handler, delay);
      }) as typeof setTimeout);
      const { settle } = render('account', api);
      await settle();
      expect(api.mineCalls).toBe(1);
      expect(reloads).toHaveLength(1);

      reloads[0]();
      await settle();

      expect(api.mineCalls).toBe(2);
      expect(reloads).toHaveLength(1);
    });

    it('un battement dont la relecture échoue garde la liste affichée', async () => {
      api = new FakePlaylistsApi();
      api.mineOutcome = MINE;
      const { el, settle } = render('account', api);
      await settle();
      api.mineOutcome = null;
      vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20_000);
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
      expect(api.mineCalls).toBe(2);
      expect(el.querySelector('[data-testid="my-playlists"]')).not.toBeNull();
    });

    it('une lecture en échec retombe sur le formulaire', async () => {
      api = new FakePlaylistsApi();
      api.mineOutcome = null;
      const { el, settle } = render('account', api);
      await settle();

      expect(el.querySelector('[data-testid="new-challenge"]')).not.toBeNull();
    });
  });
});

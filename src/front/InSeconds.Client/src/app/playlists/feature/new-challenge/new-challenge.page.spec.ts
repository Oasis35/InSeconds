import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ShareService } from '../../../core/share/share.service';
import { flushMicrotasks } from '../../../core/testing/settle';
import { signIn } from '../../../social/feature/testing/session';
import { CHALLENGE, FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { NewChallengePage } from './new-challenge.page';

describe('NewChallengePage', () => {
  let api: FakePlaylistsApi;
  let shared: string[];

  function render(who: 'account' | 'guest' = 'account') {
    api = new FakePlaylistsApi();
    shared = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), provideFakePlaylistsApi(api),
        { provide: ShareService, useValue: { share: (text: string) => { shared.push(text); return Promise.resolve('shared'); } } },
      ],
    });
    signIn(who);
    const fixture = TestBed.createComponent(NewChallengePage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const submit = async (text: string) => {
      const input = el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!;
      input.value = text;
      input.dispatchEvent(new Event('input'));
      el.querySelector<HTMLFormElement>('[data-testid="new-challenge"]')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    const click = async (testid: string) => { el.querySelector<HTMLElement>(`[data-testid="${testid}"]`)!.click(); await settle(); };
    return { fixture, el, submit, click, settle };
  }

  const text = (el: HTMLElement, testid: string) => el.querySelector(`[data-testid="${testid}"]`)?.textContent?.trim();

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
    const { fixture, el, submit } = render();
    let release!: () => void;
    api.hold = new Promise<void>(resolve => (release = resolve));

    const pending = submit('https://link.deezer.com/s/3xK9');
    await flushMicrotasks();
    fixture.detectChanges();

    expect(text(el, 'new-challenge-reading')).toBe('playlists.create.reading');
    expect(el.querySelector<HTMLButtonElement>('[data-testid="new-challenge-submit"]')!.disabled).toBe(true);
    expect(el.querySelector<HTMLInputElement>('[data-testid="new-challenge-input"]')!.disabled).toBe(true);
    release();
    await pending;
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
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

  it('un nouveau tirage refusé garde le défi prêt et dit pourquoi', async () => {
    const { el, submit, click } = render();
    await submit('https://link.deezer.com/s/3xK9');
    api.outcomes = [{ kind: 'limit_reached' }];

    await click('challenge-redraw');

    expect(text(el, 'challenge-title')).toBe('Road trip été 2019');
    expect(text(el, 'challenge-error')).toBe('errors.playlists.limit_reached');
  });

  it('la ligne « petite playlist » ne s\'affiche que pour une petite playlist', async () => {
    const { el, submit } = render();
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, playableTracks: 12, smallPlaylist: true } }];

    await submit('https://link.deezer.com/s/3xK9');

    expect(el.querySelector('[data-testid="challenge-small"]')).not.toBeNull();
  });

  it('une grande playlist n\'a pas cette ligne ni la suggestion de varier', async () => {
    const { el, submit } = render();

    await submit('https://link.deezer.com/s/3xK9');

    expect(el.querySelector('[data-testid="challenge-small"]')).toBeNull();
    expect(el.querySelector('[data-testid="challenge-another"]')).toBeNull();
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
});

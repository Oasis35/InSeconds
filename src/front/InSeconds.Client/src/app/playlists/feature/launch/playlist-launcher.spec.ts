import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ModalService } from '../../../ui/modal/modal.service';
import { CHALLENGE, FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { PlaylistLauncher } from './playlist-launcher';

describe('PlaylistLauncher', () => {
  let api: FakePlaylistsApi;
  let answer: boolean;
  let opened: unknown[];

  function setup() {
    api = new FakePlaylistsApi();
    answer = true;
    opened = [];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), provideFakePlaylistsApi(api), PlaylistLauncher,
        { provide: ModalService, useValue: { open: (_c: unknown, options: { data: unknown }) => { opened.push(options.data); return { closed: of(answer) }; } } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    return { launcher: TestBed.inject(PlaylistLauncher), navigate };
  }

  it('un texte vide est refusé sans appel', async () => {
    const { launcher, navigate } = setup();

    expect(await launcher.create('   ')).toEqual({ kind: 'invalid_playlist' });
    expect(api.calls).toEqual([]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('une playlist Spotify part en préparation, sans ouvrir le jeu', async () => {
    const { launcher, navigate } = setup();
    const link = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M';

    expect(await launcher.create(link)).toEqual({ kind: 'queued' });
    expect(api.calls).toEqual([`import:${link}`]);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('un refus de la mise en préparation est rendu tel quel', async () => {
    const { launcher } = setup();
    api.startImportOutcome = { kind: 'too_many_imports' };

    expect(await launcher.create('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M')).toEqual({ kind: 'too_many_imports' });
  });

  it('une playlist Deezer sans réserve ouvre le jeu tout de suite, sans chercher d\'abord les titres sans extrait', async () => {
    const { launcher, navigate } = setup();
    const link = 'https://link.deezer.com/s/3xK9';

    expect(await launcher.create(link)).toEqual({ kind: 'started' });
    expect(api.calls).toEqual([`create:${link}`]);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('pas assez de titres jouables : cherche les versions jouables par lots, dit où on en est, puis recrée', async () => {
    const { launcher } = setup();
    api.outcomes = [{ kind: 'not_enough_tracks' }];
    api.prepareOutcomes = [{ kind: 'ok', left: 300, unavailable: false }, { kind: 'ok', left: 120, unavailable: false }, { kind: 'ok', left: 0, unavailable: false }];
    const seen: unknown[] = [];
    const watch = setInterval(() => seen.push(launcher.preparing()), 0);

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'started' });
    clearInterval(watch);

    expect(api.calls.map(c => c.split(':')[0])).toEqual(['create', 'prepare', 'prepare', 'prepare', 'create']);
    expect(launcher.preparing()).toBeNull();
  });

  it('toujours pas assez après la recherche : le refus est rendu', async () => {
    const { launcher } = setup();
    api.outcomes = [{ kind: 'not_enough_tracks' }, { kind: 'not_enough_tracks' }];

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'not_enough_tracks' });
    expect(api.calls.map(c => c.split(':')[0])).toEqual(['create', 'prepare', 'create']);
  });

  it('une recherche qui ne progresse plus ne bloque pas la création', async () => {
    const { launcher } = setup();
    launcher.retryDelayMs = 0;
    api.outcomes = [{ kind: 'not_enough_tracks' }];
    api.prepareOutcomes = [{ kind: 'ok', left: 50, unavailable: true }];

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'started' });
    expect(api.calls.filter(c => c.startsWith('prepare:'))).toHaveLength(4);
    expect(api.calls.at(-1)).toBe('create:https://link.deezer.com/s/3xK9');
  });

  it('un refus de la préparation (pas de droit, playlist introuvable) est rendu sans recréer', async () => {
    const { launcher } = setup();
    api.outcomes = [{ kind: 'not_enough_tracks' }];
    api.prepareOutcomes = [{ kind: 'playlist_not_found' }];

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'playlist_not_found' });
    expect(api.calls.filter(c => c.startsWith('create:'))).toHaveLength(1);
  });

  it('une erreur de la préparation (réseau) laisse quand même recréer', async () => {
    const { launcher } = setup();
    api.outcomes = [{ kind: 'not_enough_tracks' }];
    api.prepareOutcomes = [{ kind: 'error' }];

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'started' });
  });

  it("une navigation refusée par le routeur n'est pas un lancement réussi", async () => {
    const { launcher, navigate } = setup();
    navigate.mockResolvedValue(false);

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'error' });
    expect(await launcher.replay(CHALLENGE.code)).toEqual({ kind: 'error' });
  });

  it.each([
    ['une petite playlist', { ...CHALLENGE, smallPlaylist: true }],
    ['une playlist plus longue que le plafond de lecture', { ...CHALLENGE, truncatedFrom: 1500, truncatedAt: 1200 }],
  ])('%s revient en « prêt » sans ouvrir le jeu', async (_name, challenge) => {
    const { launcher, navigate } = setup();
    api.outcomes = [{ kind: 'ok', challenge }];

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'ready', challenge });
    expect(navigate).not.toHaveBeenCalled();
  });

  it('un refus est rendu tel quel', async () => {
    const { launcher } = setup();
    api.outcomes = [{ kind: 'limit_reached' }];

    expect(await launcher.create('https://link.deezer.com/s/3xK9')).toEqual({ kind: 'limit_reached' });
  });

  it('▶ tire 5 autres puis ouvre le jeu, sans avertissement quand la playlist n\'est pas trop longue', async () => {
    const { launcher, navigate } = setup();

    expect(await launcher.replay('C1')).toEqual({ kind: 'started' });
    expect(api.calls).toEqual(['redraw:C1']);
    expect(opened).toEqual([]);
    expect(navigate).toHaveBeenCalledWith(['/p', CHALLENGE.code], { state: { autoStart: true } });
  });

  it('▶ prévient quand la playlist relue dépasse le plafond, et « Autre playlist » ne lance rien', async () => {
    const { launcher, navigate } = setup();
    api.outcomes = [{ kind: 'ok', challenge: { ...CHALLENGE, truncatedFrom: 1500, truncatedAt: 1200 } }];
    answer = false;

    expect(await launcher.replay('C1')).toEqual({ kind: 'cancelled' });
    expect(opened).toEqual([{ announced: 1500, limit: 1200 }]);
    expect(navigate).not.toHaveBeenCalled();
  });
});

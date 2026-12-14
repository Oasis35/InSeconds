import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, convertToParamMap, provideRouter } from '@angular/router';
import { SessionLoader } from '../../account/data-access/session-loader';
import { autoStartResolver } from './auto-start.resolver';
import { FakePlaylistPlayApi, PLAY_CHALLENGE, PLAY_STARTED, provideFakePlaylistPlayApi } from './testing/fake-playlist-play-api';

describe('autoStartResolver', () => {
  let api: FakePlaylistPlayApi;

  function run(state?: Record<string, unknown>) {
    api = new FakePlaylistPlayApi();
    return { api, resolve: () => resolveWith(state) };
  }

  function resolveWith(state?: Record<string, unknown>) {
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideFakePlaylistPlayApi(api), { provide: SessionLoader, useValue: { ensureGuest: () => Promise.resolve() } }],
    });
    vi.spyOn(TestBed.inject(Router), 'getCurrentNavigation').mockReturnValue({ extras: { state } } as never);
    const route = { paramMap: convertToParamMap({ code: 'ABCD2345' }) } as ActivatedRouteSnapshot;
    return TestBed.runInInjectionContext(() => autoStartResolver(route, {} as never)) as Promise<unknown>;
  }

  it('lit le défi et crée la partie avant l\'arrivée quand le ▶ a lancé la navigation', async () => {
    const { api, resolve } = run({ autoStart: true });

    expect(await resolve()).toEqual({ challenge: PLAY_CHALLENGE, play: PLAY_STARTED });
    expect(api.calls).toEqual(['view:ABCD2345', 'start:ABCD2345']);
  });

  it('ne fait rien pour un lien ouvert directement', async () => {
    const { api, resolve } = run({});

    expect(await resolve()).toBeNull();
    expect(api.calls).toEqual([]);
  });

  it('rend null quand la partie ne se crée pas : la page dit l\'erreur à sa place', async () => {
    const { api, resolve } = run({ autoStart: true });
    api.start = { kind: 'deezer_unavailable' };

    expect(await resolve()).toBeNull();
  });
});

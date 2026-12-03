import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { FakePlayersApi, fakePlayersApi, linkedPlayer, providePlayersApiFake } from '../../account/data-access/testing/fake-players-api';
import { contributorGuard } from './contribution.guards';

describe('contributorGuard', () => {
  let api: FakePlayersApi;

  function run(overrides: Parameters<typeof fakePlayersApi>[0] = {}) {
    api = fakePlayersApi(overrides);
    TestBed.configureTestingModule({ providers: [provideRouter([]), providePlayersApiFake(api)] });
    return TestBed.runInInjectionContext(() =>
      contributorGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot),
    ) as Promise<boolean | UrlTree>;
  }

  it('laisse passer un compte qui a le droit, une fois l\'identité lue', async () => {
    expect(await run({ getMe: vi.fn(async () => ({ ...linkedPlayer, permissions: ['catalogue.contribute'] })) })).toBe(true);
  });

  it("renvoie à l'accueil un compte sans le droit, un invité et un visiteur", async () => {
    for (const getMe of [
      vi.fn(async () => ({ ...linkedPlayer, permissions: ['players.tester'] })),
      vi.fn(async () => ({ ...linkedPlayer, isGuest: true, email: null, permissions: [] })),
      vi.fn(async () => null),
    ]) {
      TestBed.resetTestingModule();
      const result = await run({ getMe });
      expect(result).toBeInstanceOf(UrlTree);
      expect(String(result)).toBe('/');
    }
  });

  it("renvoie à l'accueil quand l'identité ne peut pas être lue", async () => {
    expect(String(await run({ getMe: vi.fn(async () => Promise.reject(new Error('réseau'))) }))).toBe('/');
  });
});

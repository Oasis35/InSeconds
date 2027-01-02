import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { providePlayersApiFake, fakePlayersApi } from '../../../account/data-access/testing/fake-players-api';
import { settle } from '../../../account/feature/testing/dom';
import { EAR_PROFILE, FakeDailyApi, provideFakeDailyApi } from '../../data-access/testing/fake-daily-api';
import { EarProfilePage } from './ear-profile.page';

describe('EarProfilePage', () => {
  // Les chiffres se lisent à leur place finale.
  const flag = globalThis.window as { __disableAnimations?: boolean };
  beforeEach(() => (flag.__disableAnimations = true));
  afterEach(() => delete flag.__disableAnimations);

  async function render(fake = new FakeDailyApi()) {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([]), providePlayersApiFake(fakePlayersApi()), provideFakeDailyApi(fake)] });
    const fixture = TestBed.createComponent(EarProfilePage);
    await settle(fixture);
    return { fixture, fake, el: fixture.nativeElement as HTMLElement };
  }

  it('montre sa moyenne en grand, ses chiffres, ses paliers et artiste ou titre', async () => {
    const api = new FakeDailyApi();
    api.earProfile = EAR_PROFILE({ bestScore: 900 });
    const { el, fake } = await render(api);

    expect(fake.calls).toContain('earProfile 8w');
    expect(fake.calls).toContain('settings');
    expect(el.querySelector('[data-testid="profile-trend"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="profile-first-step"] [data-testid="stat-value"]')?.textContent).toBe('11');
    expect(el.querySelector<HTMLElement>('[data-testid="profile-first-step"] [data-testid="stat-ring"]')?.style.getPropertyValue('--ratio')).toBe('10%');
    expect(el.querySelector('[data-testid="profile-best"] [data-testid="stat-sub"]')?.textContent).toBe('daily.profile.outOf');
    expect(el.querySelector('[data-testid="profile-streak"] [data-testid="stat-ring"]')?.classList).toContain('stat-shape--count');
    expect(el.querySelector('[data-testid="profile-steps"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="profile-split"]')).not.toBeNull();
    const segments = [...el.querySelector('[data-testid="profile-country"]')!.querySelectorAll<HTMLElement>('[aria-hidden="true"] > span')];
    expect(segments).toHaveLength(14);
    // 72 % de quatorze segments : dix allumés.
    expect(segments.filter(s => s.style.background.includes('accent-3'))).toHaveLength(10);
  });

  it('sans maximum connu, ou battu par un vieux barème, le meilleur score est un simple disque', async () => {
    for (const change of [(f: FakeDailyApi) => (f.settings = new Error('panne')), (f: FakeDailyApi) => (f.earProfile = EAR_PROFILE({ bestScore: 99_999 }))]) {
      const fake = new FakeDailyApi();
      change(fake);
      const { el } = await render(fake);

      expect(el.querySelector('[data-testid="profile-best"] [data-testid="stat-ring"]')?.classList).toContain('stat-shape--count');
      expect(el.querySelector('[data-testid="profile-best"] [data-testid="stat-sub"]')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('montre les pays des artistes, et rien sans comparaison possible', async () => {
    const { el } = await render();
    const rows = [...el.querySelectorAll('[data-testid="profile-country"]')].map(r => r.textContent!.replace(/\s+/g, ' ').trim());
    expect(rows).toEqual(['France72 %', 'États-Unis41 %']);
    TestBed.resetTestingModule();

    const none = new FakeDailyApi();
    none.earProfile = EAR_PROFILE({ countries: [] });
    expect((await render(none)).el.querySelector('[data-testid="profile-countries"]')).toBeNull();
  });

  it('une autre période relit le profil', async () => {
    const { fixture, el, fake } = await render();

    el.querySelector<HTMLButtonElement>('[data-testid="profile-period-6m"]')!.click();
    await settle(fixture);

    expect(fake.calls.at(-1)).toBe('earProfile 6m');
    expect(el.querySelector('[data-testid="profile-period-6m"]')?.getAttribute('aria-pressed')).toBe('true');
  });

  it('un navigateur sans identité : le message, pas un chargement sans fin', async () => {
    const fake = new FakeDailyApi();
    fake.earProfile = null;
    const { el } = await render(fake);

    expect(el.querySelector('[data-testid="profile-empty"]')).not.toBeNull();
  });

  it("sans partie sur la période, un message ; en cas d'erreur, l'écran d'erreur", async () => {
    const empty = new FakeDailyApi();
    empty.earProfile = EAR_PROFILE({ gamesPlayed: 0 });
    expect((await render(empty)).el.querySelector('[data-testid="profile-empty"]')).not.toBeNull();
    TestBed.resetTestingModule();

    const failing = new FakeDailyApi();
    failing.earProfile = new Error('panne');
    expect((await render(failing)).el.querySelector('app-status-screen')).not.toBeNull();
  });
});

import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { Component, signal } from '@angular/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionLoader } from '../../../account/data-access/session-loader';
import {
  FakePlayersApi, fakePlayersApi, linkedPlayer, providePlayersApiFake,
} from '../../../account/data-access/testing/fake-players-api';
import { SessionStore, SessionPlayer } from '../../../core/session/session.store';
import { AdminActionBar } from '../../data-access/admin-action-bar';
import { AdminCounts } from '../../data-access/admin-counts';
import { FakeCatalogueApi, candidate, fakeCatalogueApi, followedPlaylist, provideCatalogueApiFake, sources } from '../../data-access/testing/fake-catalogue-api';
import { ADMIN_ALERTS_LOADER } from '../../data-access/admin-status';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { FRONT_BUILD } from '../../data-access/system.store';
import { provideJobsApiFake, fakeJobsApi } from '../../data-access/testing/fake-jobs-api';
import { FakeSystemApi, fakeSystemApi, provideSystemApisFake } from '../../data-access/testing/fake-system-apis';
import { ReloadMoment, VersionService } from '../../../core/version/version.service';
import { AdminShellPage } from './admin-shell.page';
import { ADMIN_ROUTES } from '../admin.routes';
import { provideAdminApi } from '../../data-access/admin-api.providers';
import { flushMicrotasks } from '../../../core/testing/settle';

@Component({ template: '<p id="child">contenu de l\'onglet</p>' })
class ChildComponent {}

describe('AdminShellPage', () => {
  const admin: SessionPlayer = { ...linkedPlayer, isAdmin: true };
  const guest: SessionPlayer = { id: 'g1', pseudo: null, email: null, isGuest: true, isAdmin: false };
  let api: FakePlayersApi;
  let system: FakeSystemApi;
  let reloadMoment: (() => ReloadMoment) | null;
  const versionFake = { provide: VersionService, useValue: { allowReload: (moment: () => ReloadMoment) => { reloadMoment = moment; } } };

  const alertsLoader = vi.fn(async () => 0);

  beforeEach(() => { reloadMoment = null; });

  async function open(
    player: SessionPlayer | null, url = '/admin',
    options: { wide?: boolean; systemOverrides?: Partial<FakeSystemApi>; catalogue?: FakeCatalogueApi } = {},
  ) {
    api = fakePlayersApi({ getMe: vi.fn(async () => player) });
    system = fakeSystemApi(options.systemOverrides);
    // Les fournisseurs de la route passent avant ceux du module de test : les faux de l'état technique sont ajoutés à la route.
    const shell = { ...ADMIN_ROUTES[0], providers: [...(ADMIN_ROUTES[0].providers ?? []), provideSystemApisFake(system), provideJobsApiFake(fakeJobsApi()), ...(options.catalogue ? [provideCatalogueApiFake(options.catalogue)] : [])] };
    const routes = [{ ...shell, children: [{ path: '**', component: ChildComponent }] }];
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FRONT_BUILD, useValue: { deployedAt: null, commit: null, branch: null } },
        providePlayersApiFake(api),
        provideRouter([{ path: 'admin', children: routes }]),
        versionFake,
        // Le témoin de l'en-tête ne lit rien de lui-même ici : la coquille est seule à lire l'état technique.
        { provide: ADMIN_ALERTS_LOADER, useValue: alertsLoader },
        { provide: WIDE_SCREEN, useValue: signal(options.wide ?? true) },
      ],
    });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(url);
    await TestBed.inject(SessionLoader).ensureLoaded();
    harness.detectChanges();
    return { harness, element: harness.routeNativeElement as HTMLElement, session: TestBed.inject(SessionStore) };
  }

  const text = (element: HTMLElement) => (element.textContent ?? '').replace(/\s+/g, ' ');

  it('invite un visiteur à se connecter', async () => {
    const { element } = await open(null);

    expect(text(element)).toContain('admin.notLoggedIn');
    expect(element.querySelector('[data-testid="admin-gate"] a[href="/account/login"]')?.classList).toContain('app-button--primary');
    expect(element.querySelector('#child')).toBeNull();
  });

  it('traite un invité comme un visiteur : l\'admin demande un compte', async () => {
    const { element } = await open(guest);

    expect(text(element)).toContain('admin.notLoggedIn');
  });

  it('refuse l\'accès à un compte sans le rôle admin', async () => {
    const { element } = await open(linkedPlayer);

    expect(text(element)).toContain('admin.accessDenied');
    expect(text(element)).not.toContain('admin.notLoggedIn');
    expect(element.querySelector('#child')).toBeNull();
  });

  it('montre la navigation et le contenu à un admin', async () => {
    const { element } = await open(admin, '/admin/catalogue');

    expect(element.querySelector('[data-testid="admin-rail"] a[href="/admin/catalogue"]')).not.toBeNull();
    expect(element.querySelector('#child')).not.toBeNull();
    expect(text(element)).not.toContain('admin.accessDenied');
  });

  /** Les pages du rail (PC), du contrôle segmenté et les domaines de la barre du bas (téléphone). */
  const railLinks = (element: HTMLElement) => Array.from(element.querySelectorAll<HTMLAnchorElement>('[data-testid="admin-rail"] a'));
  const segments = (element: HTMLElement) => Array.from(element.querySelectorAll<HTMLAnchorElement>('[data-testid="admin-segments"] a'));
  const domains = (element: HTMLElement) => Array.from(element.querySelectorAll<HTMLAnchorElement>('[data-testid="admin-bottom-nav"] a'));
  const current = (links: HTMLAnchorElement[]) => links.filter(a => a.getAttribute('aria-current') === 'page').map(a => a.getAttribute('href'));

  it('PC : le rail montre le logo, les trois domaines et leurs pages dans l\'ordre, la page ouverte allumée', async () => {
    const { element } = await open(admin, '/admin/catalogue');

    expect(railLinks(element).map(a => a.getAttribute('href'))).toEqual([
      '/', '/admin/dashboard', '/admin/jeu', '/admin/systeme', '/admin/sources?depuis=catalogue', '/admin/a-valider', '/admin/catalogue', '/admin/themes', '/admin/joueurs', '/admin/audience', '/admin/groupes',
    ]);
    expect(current(railLinks(element))).toEqual(['/admin/catalogue']);
    expect(element.querySelector('[data-testid="admin-bottom-nav"]')).toBeNull();
    expect(element.querySelector('[data-testid="admin-segments"]')).toBeNull();
  });

  it('PC : les Sources allument leur bouton à côté du titre Contenu, aucune page', async () => {
    const { element } = await open(admin, '/admin/sources?depuis=themes');

    // Sur l'outil, le bouton garde le `?depuis=` courant : un second clic ne perd pas la page d'origine du Retour.
    expect(current(railLinks(element))).toEqual(['/admin/sources?depuis=themes']);
    expect(element.querySelector('[data-testid="rail-domain-contenu"] [data-testid="tool-sources"]')).not.toBeNull();
  });

  it('téléphone : le bouton Sources est à droite des segments sur chaque page de Contenu, pas ailleurs', async () => {
    for (const page of ['a-valider', 'catalogue', 'themes']) {
      const { element } = await open(admin, `/admin/${page}`, { wide: false });

      expect(element.querySelector('[data-testid="tool-sources"]')?.getAttribute('href')).toBe(`/admin/sources?depuis=${page}`);
      TestBed.resetTestingModule();
    }
    const { element } = await open(admin, '/admin/joueurs', { wide: false });
    expect(element.querySelector('[data-testid="tool-sources"]')).toBeNull();
  });

  it('téléphone : sur les Sources, le bouton est allumé et aucun segment ne l\'est', async () => {
    const { element } = await open(admin, '/admin/sources?depuis=catalogue', { wide: false });

    expect(current(segments(element))).toEqual([]);
    expect(element.querySelector('[data-testid="tool-sources"]')?.getAttribute('aria-current')).toBe('page');
    expect(current(domains(element))).toEqual(['/admin/catalogue']);
  });

  it('le point d\'alerte des Sources suit ce que l\'écran a lu, et vient d\'une lecture silencieuse à l\'ouverture de Contenu', async () => {
    const catalogue = fakeCatalogueApi({ getSources: vi.fn(async () => sources({ playlists: [followedPlaylist({ lastReadAt: null })] })) });
    const { harness, element } = await open(admin, '/admin/catalogue', { wide: false, catalogue });
    harness.detectChanges();

    expect(catalogue.getSources).toHaveBeenCalledTimes(1);
    expect(element.querySelector('[data-testid="tool-alert"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="tool-sources"]')?.getAttribute('aria-label')).toContain('sourcesAlert');

    TestBed.inject(AdminCounts).setSourcesAttention(false);
    harness.detectChanges();
    expect(element.querySelector('[data-testid="tool-alert"]')).toBeNull();
  });

  it('sans playlist jamais lue, pas de point ; un échec de lecture ne dit rien ; un autre domaine ne lit rien', async () => {
    const calm = fakeCatalogueApi({ getSources: vi.fn(async () => sources({ playlists: [followedPlaylist({ lastReadAt: new Date('2026-12-01T09:00:00Z') })] })) });
    const { element } = await open(admin, '/admin/themes', { wide: false, catalogue: calm });
    expect(element.querySelector('[data-testid="tool-alert"]')).toBeNull();
    TestBed.resetTestingModule();

    const failing = fakeCatalogueApi({ getSources: vi.fn(async () => { throw new Error('boom'); }) });
    const failed = await open(admin, '/admin/themes', { wide: false, catalogue: failing });
    expect(failed.element.querySelector('[data-testid="tool-alert"]')).toBeNull();
    TestBed.resetTestingModule();

    const quiet = fakeCatalogueApi();
    await open(admin, '/admin/dashboard', { wide: false, catalogue: quiet });
    expect(quiet.getSources).not.toHaveBeenCalled();
  });

  it('téléphone : la barre du bas a trois domaines, celui de la page ouverte allumé ; les segments sont ceux du domaine', async () => {
    const { element } = await open(admin, '/admin/themes?theme=3', { wide: false });

    expect(domains(element).map(a => a.getAttribute('href'))).toEqual(['/admin/dashboard', '/admin/catalogue', '/admin/joueurs']);
    expect(current(domains(element))).toEqual(['/admin/catalogue']);
    expect(segments(element).map(a => a.getAttribute('href'))).toEqual(['/admin/a-valider', '/admin/catalogue', '/admin/themes']);
    expect(current(segments(element))).toEqual(['/admin/themes']);
    expect(element.querySelector('[data-testid="admin-rail"]')).toBeNull();
  });

  it('téléphone : la page Système allume Pilotage et son segment', async () => {
    const { element } = await open(admin, '/admin/systeme', { wide: false });

    expect(current(domains(element))).toEqual(['/admin/dashboard']);
    expect(current(segments(element))).toEqual(['/admin/systeme']);
  });

  it('téléphone : le segment « À valider » montre le nombre de candidats quand il est connu et non nul', async () => {
    const { harness, element } = await open(admin, '/admin/catalogue', { wide: false });
    const counts = TestBed.inject(AdminCounts);
    const candidates = () => segments(element)[0].textContent ?? '';
    expect(candidates()).not.toMatch(/\d/);

    counts.setCandidates(7);
    harness.detectChanges();
    expect(candidates()).toContain('7');

    counts.setCandidates(0);
    harness.detectChanges();
    expect(candidates()).not.toMatch(/\d/);
  });

  it('le domaine Contenu lit en silence le nombre de candidats à son ouverture, sans ouvrir le sas', async () => {
    const catalogue = fakeCatalogueApi({
      listCandidates: vi.fn(async () => [candidate({ id: 1 }), candidate({ id: 2 }), candidate({ id: 3, isDismissed: true })]),
    });
    const { harness, element } = await open(admin, '/admin/themes', { wide: false, catalogue });
    harness.detectChanges();

    expect(catalogue.listCandidates).toHaveBeenCalledTimes(1);
    expect(segments(element)[0].textContent).toContain('2');
    expect(TestBed.inject(AdminCounts).candidates()).toBe(2);
  });

  it('un autre domaine ne lit pas le sas, et un échec de lecture laisse le segment nu', async () => {
    const quiet = fakeCatalogueApi();
    await open(admin, '/admin/dashboard', { wide: false, catalogue: quiet });
    expect(quiet.listCandidates).not.toHaveBeenCalled();
    TestBed.resetTestingModule();

    const failing = fakeCatalogueApi({ listCandidates: vi.fn(async () => { throw new Error('boom'); }) });
    const { element } = await open(admin, '/admin/catalogue', { wide: false, catalogue: failing });
    expect(failing.listCandidates).toHaveBeenCalledTimes(1);
    expect(segments(element)[0].textContent).not.toMatch(/\d/);
  });

  it('téléphone : une sélection remplace le contrôle segmenté par la barre d\'action, qui lance ses actions', async () => {
    const { harness, element } = await open(admin, '/admin/catalogue', { wide: false });
    const run = vi.fn();
    const clear = vi.fn();

    TestBed.inject(AdminActionBar).set({
      count: 2, clear,
      actions: [{ id: 'add', labelKey: 'admin.candidates.addBar', variant: 'primary', disabled: false, run }],
    });
    harness.detectChanges();

    expect(element.querySelector('[data-testid="admin-segments"]')).toBeNull();
    expect(element.querySelector('[data-testid="admin-action-bar"]')).not.toBeNull();
    (element.querySelector('[data-testid="admin-action-add"]') as HTMLElement).click();
    expect(run).toHaveBeenCalledTimes(1);
    (element.querySelector('[data-testid="admin-action-bar-clear"]') as HTMLElement).click();
    expect(clear).toHaveBeenCalledTimes(1);

    TestBed.inject(AdminActionBar).clear();
    harness.detectChanges();
    expect(element.querySelector('[data-testid="admin-action-bar"]')).toBeNull();
    expect(element.querySelector('[data-testid="admin-segments"]')).not.toBeNull();
  });

  it('PC : la barre d\'action se colle en haut du contenu, sans rail modifié', async () => {
    const { harness, element } = await open(admin, '/admin/catalogue');

    TestBed.inject(AdminActionBar).set({ count: 1, clear: vi.fn(), actions: [] });
    harness.detectChanges();

    const bar = element.querySelector('[data-testid="admin-action-bar"]')!;
    expect(bar.closest('.sticky-below-banner')).not.toBeNull();
    expect(element.querySelector('[data-testid="admin-rail"]')).not.toBeNull();
  });

  it('l\'adresse n\'est remplacée qu\'entre pages d\'un même domaine : changer de domaine l\'empile', async () => {
    const { element } = await open(admin, '/admin/catalogue', { wide: false });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');

    segments(element)[2].click();
    domains(element)[2].click();

    expect(navigate.mock.calls.map(([, extras]) => extras?.replaceUrl)).toEqual([true, false]);
  });

  it('le logo mène au jeu : « IN// » sur téléphone, IN//SECONDS dans le rail sur PC ; aucun titre « Admin »', async () => {
    for (const [wide, logo] of [[false, 'IN//'], [true, 'IN//SECONDS']] as const) {
      const { element } = await open(admin, '/admin/catalogue', { wide });

      expect(Array.from(element.querySelectorAll<HTMLAnchorElement>('a[href="/"]')).map(a => text(a).trim())).toEqual([logo]);
      expect(element.querySelector('h1')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('le pied de menu porte l\'identifiant du navigateur et la déconnexion : dans le rail sur PC, en bas de page sur téléphone ; plus de résumé API et sauvegarde', async () => {
    for (const wide of [true, false]) {
      const { harness, element } = await open(admin, '/admin/catalogue', { wide });

      const footer = element.querySelector('[data-testid="admin-session-footer"]')!;
      expect(footer).not.toBeNull();
      expect(footer.closest('[data-testid="admin-rail"]') !== null).toBe(wide);
      expect(footer.querySelector('[data-testid="browser-id"]')?.textContent).toBe(admin.id.slice(0, 8));
      expect(element.querySelector('[data-testid="system-summary"]')).toBeNull();
      expect(element.querySelector('[data-testid="admin-tech-panel"]')).toBeNull();

      element.querySelector<HTMLButtonElement>('[data-testid="admin-logout"]')!.click();
      await harness.fixture.whenStable();
      expect(api.logout).toHaveBeenCalled();
      TestBed.resetTestingModule();
    }
  });

  it('PC : « Demain » n\'est plus dans le rail ; sur téléphone elle est dans Système', async () => {
    const { harness, element } = await open(admin, '/admin/catalogue');
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(element.querySelector('[data-testid="tomorrow-readiness"]')).toBeNull();
  });

  it('téléphone : la pastille d\'état ouvre la page Système et dit le nombre d\'alertes', async () => {
    const { element } = await open(admin, '/admin/catalogue', { wide: false });

    const pill = element.querySelector('[data-testid="status-pill"]')!;
    expect(pill.getAttribute('href')).toBe('/admin/systeme');
    expect(pill.getAttribute('aria-label')).toContain('admin.system.status');
    expect(element.querySelector('[data-testid="admin-tech-panel"]')).toBeNull();
  });

  it("dit au bouton « Admin » de l'en-tête le nombre d'alertes qu'il vient de lire, sans le lire une seconde fois", async () => {
    await open(admin, '/admin/catalogue');

    await vi.waitFor(() => expect(TestBed.inject(ShellChromeStore).adminAlerts()).not.toBeNull());
    expect(alertsLoader).not.toHaveBeenCalled();
    expect(system.getInfo).toHaveBeenCalledTimes(1);
  });

  it("ne dit rien au bouton « Admin » quand l'état de l'API n'a pas pu être lu : pas de faux vert", async () => {
    await open(admin, '/admin/catalogue', { systemOverrides: { getInfo: vi.fn(() => Promise.reject(new Error('500'))) } });
    // La lecture a eu lieu et son rejet a été traité : ce qui reste en route se termine dans les microtâches.
    await vi.waitFor(() => expect(system.getInfo).toHaveBeenCalled());
    await flushMicrotasks();

    expect(system.getInfo).toHaveBeenCalled();
    expect(TestBed.inject(ShellChromeStore).adminAlerts()).toBeNull();
  });

  it('ne lit l\'état technique que pour un admin', async () => {
    await open(linkedPlayer);

    expect(system.getInfo).not.toHaveBeenCalled();
  });

  it('ne montre rien d\'une décision tant que l\'identité n\'est pas lue', async () => {
    api = fakePlayersApi({ getMe: vi.fn(() => new Promise<SessionPlayer | null>(() => undefined)) });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideHttpClient(), provideHttpClientTesting(), providePlayersApiFake(api), provideRouter([]), versionFake,
        provideAdminApi(),
      ],
    });
    const fixture = TestBed.createComponent(AdminShellPage);
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    expect(text(element)).not.toContain('admin.notLoggedIn');
    expect(text(element)).not.toContain('admin.accessDenied');
  });

  it('accepte une nouvelle version en arrière-plan, sauf pendant une saisie', async () => {
    const { element } = await open(admin, '/admin/catalogue');
    const field = document.createElement('input');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    element.querySelector('#child')!.append(field, checkbox);

    expect(reloadMoment!()).toBe('background');

    field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(reloadMoment!()).toBe('navigation');

    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    checkbox.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(reloadMoment!()).toBe('background');
  });

  it('garde la saisie en cours quand la fenêtre perd le focus (barre d\'adresse, autre onglet)', async () => {
    const { element } = await open(admin, '/admin/catalogue');
    const field = document.createElement('input');
    element.querySelector('#child')!.append(field);
    field.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));

    vi.spyOn(document, 'hasFocus').mockReturnValue(false);
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(reloadMoment!()).toBe('navigation');

    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    field.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
    expect(reloadMoment!()).toBe('background');
  });

  it('affiche l\'identifiant du navigateur dans tous les cas', async () => {
    const { element } = await open(linkedPlayer);

    expect(element.querySelector('[data-testid="admin-gate"] [data-testid="browser-id"]')?.textContent).toBe(linkedPlayer.id.slice(0, 8));
  });

  it('relit l\'état technique quand l\'onglet redevient visible', async () => {
    const { harness } = await open(admin, '/admin/catalogue');
    await harness.fixture.whenStable();
    expect(system.getInfo).toHaveBeenCalledTimes(1);

    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await harness.fixture.whenStable();

    expect(system.getInfo).toHaveBeenCalledTimes(2);
  });

});

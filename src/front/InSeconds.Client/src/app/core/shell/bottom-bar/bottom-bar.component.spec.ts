import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../session/session.store';
import { ShellChromeStore } from '../shell-chrome.store';
import { CHALLENGE_STATUS_SOURCES, ChallengeStatusSource } from '../challenge-status';
import { flushMicrotasks } from '../../testing/settle';
import { BAR_CONTRIBUTE } from '../bar-contribute-slot/bar-contribute-slot';
import { BottomBarComponent } from './bottom-bar.component';

/** Un défi déclaré par un mode : la barre n'en lit que l'id et la lecture. */
function source(load: () => Promise<boolean | null>): ChallengeStatusSource {
  return { id: 'daily', link: '/', leftKey: '', titleKey: '', doneKey: '', leftHoursKey: '', leftMinutesKey: '', secondsUntilNext: () => 0, load };
}

@Component({ selector: 'app-fake-contribute-tab', template: '<a data-testid="tab-contribute">Contribuer</a>', changeDetection: ChangeDetectionStrategy.OnPush })
class FakeContributeTabComponent {}

describe('BottomBarComponent', () => {
  async function render(url: string, state: { immersive?: boolean; finale?: boolean; dailyDone?: boolean | null }) {
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([{ path: '**', children: [] }])] });
    const chrome = TestBed.inject(ShellChromeStore);
    chrome.setImmersive(state.immersive ?? false);
    chrome.setFinale(state.finale ?? false);
    chrome.setChallengePending('daily', state.dailyDone === undefined || state.dailyDone === null ? null : !state.dailyDone);
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(BottomBarComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement, chrome };
  }

  afterEach(() => document.documentElement.classList.remove('has-bottom-bar'));

  it('apparaît sur le jeu du jour, pour tout le monde, et réserve sa place', async () => {
    const { el } = await render('/daily', {});
    expect(el.querySelector('[data-testid="bottom-bar"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="tab-daily"]')?.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-testid="tab-daily"]')?.classList).toContain('bar-tab--active');
    expect(el.querySelector('[data-testid="tab-history"]')?.classList).not.toContain('bar-tab--active');
    expect(document.documentElement.classList.contains('has-bottom-bar')).toBe(true);
  });

  it("l'onglet Jouer mène à la racine et s'allume sur la racine comme sur /daily", async () => {
    const { el } = await render('/', {});
    expect(el.querySelector('[data-testid="tab-daily"]')?.getAttribute('href')).toBe('/');
    expect(el.querySelector('[data-testid="tab-daily"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('disparaît pendant une manche et hors du jeu', async () => {
    expect((await render('/ranking', { immersive: true })).el.querySelector('[data-testid="bottom-bar"]')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render('/', { finale: true })).el.querySelector('[data-testid="bottom-bar"]')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render('/legal', {})).el.querySelector('[data-testid="bottom-bar"]')).toBeNull();
  });

  it("un contributeur a l'onglet « Contribuer », fourni par son domaine, juste avant le profil", async () => {
    TestBed.configureTestingModule({ providers: [{ provide: BAR_CONTRIBUTE, useValue: { load: () => Promise.resolve(FakeContributeTabComponent) } }] });
    const { el, fixture } = await render('/contribuer/voter', {});
    const tabs = () => [...el.querySelectorAll('nav a')].map(a => a.getAttribute('data-testid'));
    expect(tabs()).toEqual(['tab-daily', 'tab-ranking', 'tab-history', 'tab-account']);

    TestBed.inject(SessionStore).signedIn({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions: ['catalogue.contribute'] });
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(tabs()).toEqual(['tab-daily', 'tab-ranking', 'tab-history', 'tab-contribute', 'tab-account']);
    expect(el.querySelector('[aria-current]')).toBeNull();
  });

  it("le défi du jour à faire s'agite, pas quand il est joué", async () => {
    const { el, fixture, chrome } = await render('/ranking', { dailyDone: false });
    expect(el.querySelector('[data-testid="daily-pending"]')).not.toBeNull();
    chrome.setChallengePending('daily', false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="daily-pending"]')).toBeNull();
  });

  it("un point violet sur Groupes tant que l'annonce des groupes le demande", async () => {
    const { el, fixture, chrome } = await render('/', {});
    expect(el.querySelector('[data-testid="ranking-new"]')).toBeNull();
    chrome.setGroupsNew(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="ranking-new"]')).not.toBeNull();
  });

  it("un point violet sur Groupes tant qu'un défi de groupe attend le joueur", async () => {
    const { el, fixture, chrome } = await render('/', {});
    chrome.setGroupChallengePending(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="ranking-new"]')).not.toBeNull();
    chrome.setGroupChallengePending(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="ranking-new"]')).toBeNull();
  });

  it("l'historique a un seul onglet pour ses deux pages, et n'allume pas celui du mode", async () => {
    const { el } = await render('/history/daily/2026-12-01', {});
    expect(el.querySelector('[data-testid="tab-history"]')?.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-testid="tab-history"]')?.getAttribute('href')).toBe('/history');
    expect(el.querySelector('[data-testid="tab-daily"]')?.getAttribute('aria-current')).toBeNull();
    TestBed.resetTestingModule();
    expect((await render('/history/daily?mois=2026-10', {})).el.querySelector('[data-testid="tab-daily"]')?.getAttribute('aria-current')).toBeNull();
  });

  it('« Groupes » ouvre le classement entre amis et s\'allume sur ses pages', async () => {
    const { el } = await render('/ranking?group=4', {});
    expect(el.querySelector('[data-testid="tab-ranking"]')?.getAttribute('href')).toBe('/ranking');
    expect(el.querySelector('[data-testid="tab-ranking"]')?.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('[data-testid="tab-daily"]')?.getAttribute('aria-current')).toBeNull();
  });

  it("quatre entrées : l'accueil reste allumé sur ses pages et la barre ne porte plus les liens légaux", async () => {
    const { el } = await render('/daily', {});
    expect([...el.querySelectorAll('nav a')].map(a => a.getAttribute('data-testid'))).toEqual(['tab-daily', 'tab-ranking', 'tab-history', 'tab-account']);
    expect(el.querySelector('[data-testid="tab-daily"]')?.getAttribute('aria-current')).toBe('page');
    expect(el.querySelector('a[href="/legal"]')).toBeNull();
  });

  it('« Profil » ouvre le profil d\'un compte, « Connexion » est l\'entrée d\'un invité', async () => {
    const { el } = await render('/daily', {});
    expect(el.querySelector('[data-testid="tab-account"]')?.getAttribute('href')).toBe('/account/login');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([{ path: '**', children: [] }])] });
    TestBed.inject(SessionStore).signedIn({ id: 'p1', pseudo: 'Léa', email: 'l@e.fr', isGuest: false, isAdmin: false });
    await TestBed.inject(Router).navigateByUrl('/account/profile');
    const fixture = TestBed.createComponent(BottomBarComponent);
    fixture.detectChanges();
    const tab = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="tab-account"]');
    expect(tab?.getAttribute('href')).toBe('/account/profile');
    expect(tab?.getAttribute('aria-current')).toBe('page');
  });

  it("sur l'accueil, il laisse le jeu du jour dire où il en est ; en le quittant sans réponse, il le lit", async () => {
    const daily = vi.fn(async () => true);
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([{ path: '**', children: [] }]), { provide: CHALLENGE_STATUS_SOURCES, multi: true, useValue: source(daily) }] });
    await TestBed.inject(Router).navigateByUrl('/');
    TestBed.createComponent(BottomBarComponent).detectChanges();
    await flushMicrotasks();
    expect(daily).not.toHaveBeenCalled();

    await TestBed.inject(Router).navigateByUrl('/ranking');
    TestBed.tick();
    await flushMicrotasks();
    expect(daily).toHaveBeenCalledTimes(1);
    const chrome = TestBed.inject(ShellChromeStore);
    expect(chrome.challengePending('daily')).toBe(true);

    // Retour sur l'accueil, qui oublie l'état le temps de le relire, puis départ avant sa réponse.
    await TestBed.inject(Router).navigateByUrl('/');
    chrome.setChallengePending('daily', null);
    TestBed.tick();
    await TestBed.inject(Router).navigateByUrl('/ranking');
    TestBed.tick();
    await flushMicrotasks();
    expect(daily).toHaveBeenCalledTimes(2);
    expect(chrome.challengePending('daily')).toBe(true);
  });

  it("arrivé directement sur une page de la barre, il lit si le défi du jour est joué, sans écraser ce que le jeu du jour a dit", async () => {
    const daily = vi.fn(async () => false);
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([{ path: '**', children: [] }]), { provide: CHALLENGE_STATUS_SOURCES, multi: true, useValue: source(daily) }] });
    const chrome = TestBed.inject(ShellChromeStore);
    await TestBed.inject(Router).navigateByUrl('/ranking');
    TestBed.createComponent(BottomBarComponent).detectChanges();
    for (let i = 0; i < 6; i++) { TestBed.tick(); await Promise.resolve(); }
    expect(daily).toHaveBeenCalledTimes(1);
    expect(chrome.challengePending('daily')).toBe(false);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([{ path: '**', children: [] }]), { provide: CHALLENGE_STATUS_SOURCES, multi: true, useValue: source(async () => false) }] });
    const other = TestBed.inject(ShellChromeStore);
    other.setChallengePending('daily', true);
    TestBed.createComponent(BottomBarComponent).detectChanges();
    for (let i = 0; i < 6; i++) { TestBed.tick(); await Promise.resolve(); }
    expect(other.challengePending('daily')).toBe(true);
  });
});

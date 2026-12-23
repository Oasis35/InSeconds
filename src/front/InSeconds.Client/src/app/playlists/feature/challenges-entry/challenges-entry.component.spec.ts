import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { GROUP_SEEN_KEY, GroupNews } from '../../data-access/group-news';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupAlert } from '../../domain/group-alert';
import { ChallengesEntryComponent } from './challenges-entry.component';

describe('ChallengesEntryComponent', () => {
  const alert = (code: string, extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code, title: 'Soirée 90', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore: null, myRank: null,
    groupId: 1, isMine: false, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
  });
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

  afterEach(() => localStorage.removeItem(GROUP_SEEN_KEY));

  let api: FakePlaylistsApi;

  function render(permissions: string[] | null, alerts: GroupAlert[] | null) {
    api = new FakePlaylistsApi();
    api.groupAlertsOutcome = alerts;
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    // L'entrée embarque son propre client d'API : on met le faux à sa place.
    TestBed.overrideComponent(ChallengesEntryComponent, { set: { providers: [provideFakePlaylistsApi(api)] } });
    if (permissions) TestBed.inject(SessionStore).signedIn(player(permissions));
    const fixture = TestBed.createComponent(ChallengesEntryComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    return { el, settle };
  }

  const pending = () => TestBed.inject(ShellChromeStore).groupChallengePending();

  it('montre une ligne par défi à jouer, avec son ▶, et allume le point de Groupes', async () => {
    const { el, settle } = render(['players.tester'], [alert('A'), alert('B', { creatorPseudo: null }), alert('J', { myScore: 4200, myRank: 1 }), alert('S', { isMine: true })]);
    await settle();

    expect(el.querySelectorAll('[data-testid="home-challenge-row"]')).toHaveLength(2);
    expect(el.querySelector('[data-testid="home-challenge-title"]')!.textContent).toContain('playlists.groupAlert.one');
    expect(el.querySelectorAll('[data-testid="home-challenge-title"]')[1].textContent).toContain('playlists.groupAlert.anon');
    expect(el.querySelector('[data-testid="home-challenge-play"]')!.getAttribute('href')).toBe('/p/A');
    expect(pending()).toBe(true);
  });

  it('ne montre rien sans défi à jouer, mais passe tout à la cloche', async () => {
    const { el, settle } = render(['players.tester'], [alert('S', { isMine: true, playedBy: ['Julie'] })]);
    await settle();

    expect(el.querySelector('[data-testid="home-challenges"]')).toBeNull();
    expect(TestBed.inject(GroupNews).alerts().map(a => a.code)).toEqual(['S']);
    expect(pending()).toBe(false);
  });

  it('note les défis découverts pour le « du neuf » de « Tes playlists »', async () => {
    const { settle } = render(['players.tester'], [alert('S', { isMine: true })]);
    await settle();

    expect(TestBed.inject(GroupNews).seen()).toEqual({ 'S:1': { played: 2, ended: false } });
  });

  it('garde les lignes quand la relecture du battement échoue', async () => {
    const { el, settle } = render(['players.tester'], [alert('A')]);
    await settle();
    api.groupAlertsOutcome = null;
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 20_000);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();

    expect(api.groupAlertCalls).toBe(2);
    expect(el.querySelector('[data-testid="home-challenge-row"]')).not.toBeNull();
  });

  it('un compte sans le droit testeur, ou un visiteur, ne lit rien et ne voit rien', async () => {
    const { el, settle } = render(['catalogue.contribute'], [alert('A')]);
    await settle();

    expect(api.groupAlertCalls).toBe(0);
    expect(el.querySelector('[data-testid="home-challenges"]')).toBeNull();
    expect(pending()).toBe(false);
  });
});

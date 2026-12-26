import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupAlert } from '../../domain/group-alert';
import { GroupHistoryEntryComponent } from './group-history-entry.component';

describe('GroupHistoryEntryComponent', () => {
  const alert = (over: Partial<GroupAlert>): GroupAlert => ({
    code: 'ABCD2345', title: 'Soirée 90s', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 3, playedCount: 1, myScore: null, myRank: null, groupId: 7,
    isMine: false, isActive: true, expiresAt: new Date('2026-12-30T00:00:00Z'), endedAt: null, playedBy: [], ...over,
  });

  async function render(alerts: readonly GroupAlert[] | null, permissions: readonly string[] = ['playlists.access'], guest = false) {
    const api = new FakePlaylistsApi();
    api.groupAlertsOutcome = alerts;
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    TestBed.overrideComponent(GroupHistoryEntryComponent, { set: { providers: [provideFakePlaylistsApi(api)] } });
    TestBed.inject(SessionStore).signedIn({ id: 'p1', pseudo: guest ? null : 'Alice', email: guest ? null : 'a@example.com', isGuest: guest, isAdmin: false, permissions });
    const fixture = TestBed.createComponent(GroupHistoryEntryComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
    return { api, element: fixture.nativeElement as HTMLElement };
  }

  it("montre l'entrée vers /history/groups avec le nombre de défis terminés et à jouer", async () => {
    const { element } = await render([alert({ isActive: false, myScore: 900, myRank: 1 }), alert({ code: 'WXYZ6789' })]);

    expect(element.querySelector('a[data-testid="history-groups"]')!.getAttribute('href')).toBe('/history/groups');
    expect(element.querySelector('[data-testid="history-groups-meta"]')!.textContent).toContain('playlists.history.entryMeta');
  });

  it("ne montre rien sans défi de groupe", async () => {
    expect((await render([])).element.querySelector('a')).toBeNull();
  });

  it("ne lit rien et ne montre rien à qui n'y a pas accès ou n'a pas de compte", async () => {
    const notTester = await render([alert({})], []);
    expect(notTester.api.groupAlertCalls).toBe(0);
    expect(notTester.element.querySelector('a')).toBeNull();

    TestBed.resetTestingModule();
    const guest = await render([alert({})], ['playlists.access'], true);
    expect(guest.api.groupAlertCalls).toBe(0);
  });
});

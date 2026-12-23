import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupAlert } from '../../domain/group-alert';
import { GroupHistoryPage } from './group-history.page';

describe('GroupHistoryPage', () => {
  const ended = (over: Partial<GroupAlert>): GroupAlert => ({
    code: 'ABCD2345', title: 'Soirée 90s', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 3, playedCount: 3, myScore: 900, myRank: 1, groupId: 7,
    isMine: false, isActive: false, expiresAt: new Date('2026-11-20T00:00:00Z'), endedAt: new Date('2026-11-20T00:00:00Z'), playedBy: [], ...over,
  });

  async function render(alerts: readonly GroupAlert[] | null, tester = true) {
    const api = new FakePlaylistsApi();
    api.groupAlertsOutcome = alerts;
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' }), provideFakePlaylistsApi(api)] });
    const session = TestBed.inject(SessionStore);
    session.signedIn({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions: tester ? ['players.tester'] : [] });
    session.markLoaded();
    const fixture = TestBed.createComponent(GroupHistoryPage);
    fixture.detectChanges();
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('a un seul h1 et un lien de retour vers l\'historique du défi', async () => {
    const element = await render([]);

    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(element.querySelector('a[data-testid="group-history-back"]')!.getAttribute('href')).toBe('/history/daily');
  });

  it('regroupe les défis terminés par mois, sans les défis encore ouverts', async () => {
    const element = await render([ended({}), ended({ code: 'WXYZ6789', endedAt: new Date('2026-10-05T00:00:00Z'), expiresAt: new Date('2026-10-05T00:00:00Z') }), ended({ code: 'OPEN2345', isActive: true, endedAt: null })]);

    expect(element.querySelectorAll('[data-testid="group-history-month"]')).toHaveLength(2);
    expect(element.querySelectorAll('[data-testid="group-row"]')).toHaveLength(2);
  });

  it("dit qu'il n'y a rien à montrer, y compris à qui n'est pas testeur", async () => {
    expect((await render([])).querySelector('[data-testid="group-history-empty"]')).not.toBeNull();
    TestBed.resetTestingModule();
    expect((await render(null, false)).querySelector('[data-testid="group-history-empty"]')).not.toBeNull();
  });
});

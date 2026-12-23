import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { SessionStore } from '../../../core/session/session.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { BELL_SEEN_KEY, GroupNews } from '../../data-access/group-news';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupAlert } from '../../domain/group-alert';
import { GroupChallengeSheetComponent } from '../group-challenge-sheet/group-challenge-sheet.component';
import { NotificationsSheetComponent } from '../notifications-sheet/notifications-sheet.component';
import { ChallengeBellComponent } from './challenge-bell.component';

describe('ChallengeBellComponent', () => {
  const alert = (code: string, extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code, title: 'Soirée 90', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore: null, myRank: null,
    groupId: 1, isMine: false, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
  });
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

  const sent = alert('S', { isMine: true, playedBy: ['Julie'] });

  afterEach(() => localStorage.removeItem(BELL_SEEN_KEY));

  function render(alerts: GroupAlert[], chosen: GroupAlert | undefined = undefined, permissions = ['players.tester']) {
    const openSheet = vi.fn((component: unknown) => ({ closed: of(component === NotificationsSheetComponent ? chosen : undefined) }));
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([]), { provide: ModalService, useValue: { openSheet } }] });
    TestBed.overrideComponent(ChallengeBellComponent, { set: { providers: [provideFakePlaylistsApi(new FakePlaylistsApi())] } });
    TestBed.inject(SessionStore).signedIn(player(permissions));
    TestBed.inject(GroupNews).publish(alerts);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(ChallengeBellComponent);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { fixture.detectChanges(); await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const bell = () => el.querySelector<HTMLButtonElement>('[data-testid="home-bell"]');
    const count = () => el.querySelector('[data-testid="home-bell-count"]')?.textContent?.trim();
    return { settle, bell, count, el, openSheet, navigate };
  }

  it('n\'existe pas sans défi à jouer ni réponse à un défi envoyé', async () => {
    const { settle, bell } = render([alert('J', { myScore: 4200, myRank: 1, isActive: false }), alert('M', { isMine: true })]);
    await settle();

    expect(bell()).toBeNull();
  });

  it('gigote et compte les défis pas lus', async () => {
    const { settle, el, count } = render([sent, { ...sent, code: 'T' }]);
    await settle();

    expect(count()).toBe('2');
    expect(el.querySelector('svg')!.classList.contains('ringing')).toBe(true);
  });

  it('ouvrir la liste marque tout comme lu : la cloche reste, calme', async () => {
    const { settle, bell, count, el, openSheet } = render([sent]);
    await settle();

    bell()!.click();
    await settle();

    expect(openSheet).toHaveBeenCalledWith(NotificationsSheetComponent, expect.objectContaining({ data: { alerts: [sent], unreadKeys: ['S:1'] } }));
    expect(openSheet).toHaveBeenCalledTimes(1);
    expect(bell()).not.toBeNull();
    expect(count()).toBeUndefined();
    expect(el.querySelector('svg')!.classList.contains('ringing')).toBe(false);
    expect(localStorage.getItem(BELL_SEEN_KEY)).toBe('{"S:1":1}');
  });

  it('une ligne choisie ouvre le détail du défi', async () => {
    const { settle, bell, openSheet } = render([sent], sent);
    await settle();

    bell()!.click();
    await settle();

    expect(openSheet).toHaveBeenCalledWith(GroupChallengeSheetComponent, expect.objectContaining({ data: { code: 'S', groupId: 1, groupName: 'Les Bleus', title: 'Soirée 90' } }));
  });

  it('un défi reçu sonne la cloche et mène à son jeu', async () => {
    const received = alert('A');
    const { settle, bell, count, openSheet, navigate } = render([received], received);
    await settle();
    expect(count()).toBe('1');

    bell()!.click();
    await settle();

    expect(navigate).toHaveBeenCalledWith(['/p', 'A']);
    expect(openSheet).toHaveBeenCalledTimes(1);
  });

  it('un défi reçu déjà joué reste lisible, sans pastille, et ouvre son détail', async () => {
    const played = alert('J', { myScore: 4200, myRank: 2 });
    const { settle, bell, count, openSheet } = render([played], played);
    await settle();
    expect(count()).toBeUndefined();

    bell()!.click();
    await settle();

    expect(openSheet).toHaveBeenCalledWith(GroupChallengeSheetComponent, expect.objectContaining({ data: { code: 'J', groupId: 1, groupName: 'Les Bleus', title: 'Soirée 90' } }));
  });

  it('rien pour un compte sans le droit testeur', async () => {
    const { settle, bell } = render([sent], undefined, []);
    await settle();

    expect(bell()).toBeNull();
  });
});

import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { BELL_SEEN_KEY, GroupNews } from '../../data-access/group-news';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { GroupAlert } from '../../domain/group-alert';
import { GroupChallengeSheetComponent } from '../group-challenge-sheet/group-challenge-sheet.component';
import { BellNewsComponent } from './bell-news.component';
import { ChallengeBellNews } from './challenge-bell-news';

describe('BellNewsComponent', () => {
  const alert = (code: string, extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code, title: 'Soirée 90', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore: null, myRank: null,
    groupId: 1, isMine: false, isActive: true, expiresAt: new Date('2099-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
  });
  const sent = (code: string, playedBy: string[], myRank: number | null = 1) => alert(code, { isMine: true, playedBy, myRank });

  afterEach(() => localStorage.removeItem(BELL_SEEN_KEY));

  function render(alerts: GroupAlert[], seen: Record<string, number> = {}) {
    localStorage.setItem(BELL_SEEN_KEY, JSON.stringify(seen));
    const close = vi.fn();
    const openSheet = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideRouter([]), { provide: DialogRef, useValue: { close } }, { provide: ModalService, useValue: { openSheet } }],
    });
    const news = TestBed.inject(GroupNews);
    news.publish(alerts);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(BellNewsComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const get = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const rows = () => [...el.querySelectorAll<HTMLElement>('[data-testid="notification-row"]')];
    return { get, rows, news, close, openSheet, navigate, bell: TestBed.inject(ChallengeBellNews), refresh: () => fixture.detectChanges() };
  }

  it('dit qui a joué (un, deux, plus) et donne la place quand le joueur en a une', () => {
    const { rows } = render([sent('A', ['Julie']), sent('B', ['Julie', 'Max']), sent('C', ['Julie', 'Max', 'Tom'], null)]);

    expect(rows().map(r => r.textContent)).toEqual([
      expect.stringContaining('playlists.bell.one'), expect.stringContaining('playlists.bell.two'), expect.stringContaining('playlists.bell.many'),
    ]);
    expect(rows()[0].textContent).toContain('playlists.bell.metaRank');
    expect(rows()[2].textContent).not.toContain('playlists.bell.metaRank');
  });

  it('un défi reçu dit qui défie et porte le ▶ ; déjà joué, de qui il vient et la place', () => {
    const { rows } = render([alert('A'), alert('B', { creatorPseudo: null }), alert('J', { myScore: 4200, myRank: 2 })]);

    expect(rows()[0].textContent).toContain('playlists.groupAlert.one');
    expect(rows()[1].textContent).toContain('playlists.groupAlert.anon');
    expect(rows()[2].textContent).toContain('playlists.bell.from');
    expect(rows()[2].textContent).toContain('playlists.bell.metaRank');
    expect(rows().map(r => r.querySelector('[data-testid="notification-play"]') !== null)).toEqual([true, true, false]);
  });

  it('les pas lues d\'abord ; « Tout marquer comme lu » les garde à leur place, plus légères', () => {
    const { rows, get, bell, refresh } = render([sent('A', ['Julie']), sent('B', ['Julie', 'Max'])], { 'A:1': 1 });
    const fresh = () => rows().map(r => r.querySelector('[data-testid="notification-unread"]') !== null);
    const texts = () => rows().map(r => (r.textContent!.includes('playlists.bell.two') ? 'B' : 'A'));

    expect(texts()).toEqual(['B', 'A']);
    expect(fresh()).toEqual([true, false]);
    expect(get('bell-unread')?.textContent).toContain('playlists.bell.unreadOne');
    expect(bell.unread()).toBe(1);

    get('bell-read-all')!.click();
    refresh();

    expect(texts()).toEqual(['B', 'A']);
    expect(fresh()).toEqual([false, false]);
    expect(get('bell-unread')).toBeNull();
    expect(get('bell-read-all')).toBeNull();
    expect(bell.unread()).toBe(0);
    expect(JSON.parse(localStorage.getItem(BELL_SEEN_KEY)!)).toEqual({ 'A:1': 1, 'B:1': 2 });
  });

  it('ouvrir la bulle ne marque rien comme lu', () => {
    expect(render([sent('A', ['Julie'])]).bell.unread()).toBe(1);
  });

  it('un défi à jouer mène à son jeu et ne marque que lui comme lu', () => {
    const { rows, close, navigate, openSheet, news } = render([alert('A'), sent('S', ['Julie'])]);

    rows()[0].click();

    expect(close).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/p', 'A']);
    expect(openSheet).not.toHaveBeenCalled();
    expect(news.unread().map(a => a.code)).toEqual(['S']);
  });

  it('une autre ligne ouvre le détail du défi, avec une API qui survit à la bulle', () => {
    const { rows, close, openSheet } = render([sent('S', ['Julie'])]);

    rows()[0].click();

    expect(close).toHaveBeenCalledTimes(1);
    expect(openSheet).toHaveBeenCalledWith(GroupChallengeSheetComponent, expect.objectContaining({ data: { code: 'S', groupId: 1, groupName: 'Les Bleus', title: 'Soirée 90' } }));
    expect(openSheet.mock.calls[0][1].injector.get(PlaylistsApi)).toBeInstanceOf(PlaylistsApi);
  });

  it('tant que les défis ne sont pas lus, ne dit pas « Rien de neuf »', () => {
    const { get, news, refresh } = render([]);
    news.forget();
    refresh();

    expect(get('bell-empty')).toBeNull();
    expect(get('bell-loading')).not.toBeNull();
  });

  it('sans rien, le dit', () => {
    const { get, rows } = render([]);

    expect(rows()).toHaveLength(0);
    expect(get('bell-empty')).not.toBeNull();
  });
});

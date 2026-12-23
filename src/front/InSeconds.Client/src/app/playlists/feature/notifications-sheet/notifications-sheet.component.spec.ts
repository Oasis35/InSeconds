import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { GroupAlert } from '../../domain/group-alert';
import { NotificationsData, NotificationsSheetComponent } from './notifications-sheet.component';

describe('NotificationsSheetComponent', () => {
  const alert = (code: string, extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code, title: 'Soirée 90', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore: null, myRank: null,
    groupId: 1, isMine: false, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
  });
  const player = (permissions: string[]) => ({ id: 'p1', pseudo: 'Alice', email: 'a@example.com', isGuest: false, isAdmin: false, permissions });

  function render(data: NotificationsData) {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: data }, { provide: DialogRef, useValue: { close } }] });
    const fixture = TestBed.createComponent(NotificationsSheetComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  const sent = (code: string, playedBy: string[], myRank: number | null = 1) => alert(code, { isMine: true, playedBy, myRank });

  it('dit qui a joué (un, deux, plus), marque les pas lus et donne la place quand le joueur en a une', () => {
    const { el } = render({ alerts: [sent('A', ['Julie']), sent('B', ['Julie', 'Max']), sent('C', ['Julie', 'Max', 'Tom'], null)], unreadKeys: ['B:1'] });
    const rows = [...el.querySelectorAll('[data-testid="notification-row"]')];

    expect(rows.map(r => r.textContent)).toEqual([
      expect.stringContaining('playlists.bell.one'), expect.stringContaining('playlists.bell.two'), expect.stringContaining('playlists.bell.many'),
    ]);
    expect(rows[0].textContent).toContain('playlists.bell.metaRank');
    expect(rows[2].textContent).not.toContain('playlists.bell.metaRank');
    expect(rows.map(r => r.querySelector('[data-testid="notification-unread"]') !== null)).toEqual([false, true, false]);
  });

  it('un défi reçu dit qui défie, sans place', () => {
    const { el } = render({ alerts: [alert('A'), alert('B', { creatorPseudo: null })], unreadKeys: [] });
    const rows = [...el.querySelectorAll('[data-testid="notification-row"]')];

    expect(rows[0].textContent).toContain('playlists.groupAlert.one');
    expect(rows[1].textContent).toContain('playlists.groupAlert.anon');
    expect(rows[0].textContent).not.toContain('playlists.bell.metaRank');
  });

  it('un défi reçu déjà joué dit de qui il vient et la place du joueur', () => {
    const { el } = render({ alerts: [alert('J', { myScore: 4200, myRank: 2 })], unreadKeys: [] });

    expect(el.querySelector('[data-testid="notification-row"]')!.textContent).toContain('playlists.bell.from');
    expect(el.querySelector('[data-testid="notification-row"]')!.textContent).toContain('playlists.bell.metaRank');
  });

  it('toucher une ligne rend le défi', () => {
    const chosen = sent('A', ['Julie']);
    const { el, close } = render({ alerts: [chosen], unreadKeys: [] });

    el.querySelector<HTMLButtonElement>('[data-testid="notification-row"]')!.click();

    expect(close).toHaveBeenCalledWith(chosen);
  });
});

import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { GroupChallengeDetail } from '../../domain/group-alert';
import { GroupChallengeSheetComponent } from './group-challenge-sheet.component';

describe('GroupChallengeSheetComponent', () => {
  const detail = (extra: Partial<GroupChallengeDetail> = {}): GroupChallengeDetail => ({
    groupName: 'Les Bleus', expiresAt: new Date('2026-12-19T00:00:00Z'), endedAt: null, isActive: true, isMine: true, memberCount: 3, playedCount: 2,
    members: [
      { pseudo: 'Léa', played: true, score: 4200, isMe: false },
      { pseudo: 'Alice', played: true, score: 3100, isMe: true },
      { pseudo: 'Sam', played: false, score: null, isMe: false },
    ],
    ...extra,
  });

  function render(outcome: GroupChallengeDetail | null) {
    const api = new FakePlaylistsApi();
    api.detailOutcome = outcome;
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideFakePlaylistsApi(api),
        { provide: DIALOG_DATA, useValue: { code: 'ABCD2345', groupId: 7, groupName: 'Les Bleus', title: 'Soirée 90s' } },
        { provide: DialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(GroupChallengeSheetComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    return { api, el, close, settle, q };
  }

  it('lit le défi du groupe puis liste qui a joué et qui n\'a pas encore joué, sans « en cours »', async () => {
    const { api, el, settle, q } = render(detail());
    expect(q('group-sheet-loading')).not.toBeNull();
    await settle();

    expect(api.calls).toContain('detail:ABCD2345:7');
    const rows = el.querySelectorAll('[data-testid="group-sheet-member"]');
    expect(rows).toHaveLength(3);
    expect(rows[0].textContent).toContain('Léa');
    expect(rows[2].textContent).toContain('playlists.follow.notYet');
    expect(q('group-sheet-locked')).toBeNull();
  });

  it('ne dit que le nombre de joueurs tant que le créateur n\'a pas fini sa partie', async () => {
    const { el, settle, q } = render(detail({ members: null }));
    await settle();

    expect(el.querySelectorAll('[data-testid="group-sheet-member"]')).toHaveLength(0);
    expect(q('group-sheet-locked')).not.toBeNull();
  });

  it('« Annuler le défi » demande une confirmation, puis clôt le défi et se ferme sur « ended »', async () => {
    const { api, close, settle, q } = render(detail());
    await settle();

    q('group-sheet-cancel')!.click();
    await settle();
    expect(q('group-sheet-confirm')).not.toBeNull();
    expect(api.calls.some(call => call.startsWith('end:'))).toBe(false);

    q('group-sheet-confirm-yes')!.click();
    await settle();
    expect(api.calls).toContain('end:ABCD2345:7');
    expect(close).toHaveBeenCalledWith('ended');
  });

  it('« Garder le défi » referme la confirmation sans rien clore', async () => {
    const { api, close, settle, q } = render(detail());
    await settle();
    q('group-sheet-cancel')!.click();
    await settle();

    q('group-sheet-confirm-no')!.click();
    await settle();

    expect(q('group-sheet-confirm')).toBeNull();
    expect(api.calls.some(call => call.startsWith('end:'))).toBe(false);
    expect(close).not.toHaveBeenCalled();
  });

  it('un échec de l\'annulation reste sur la feuille et le dit', async () => {
    const { api, close, settle, q } = render(detail());
    api.endOutcome = { kind: 'error' };
    await settle();
    q('group-sheet-cancel')!.click();
    await settle();
    q('group-sheet-confirm-yes')!.click();
    await settle();

    expect(q('group-sheet-error')).not.toBeNull();
    expect(close).not.toHaveBeenCalled();
  });

  it('un défi déjà terminé n\'offre pas d\'annulation', async () => {
    const { settle, q } = render(detail({ isActive: false, endedAt: new Date('2026-12-18T00:00:00Z') }));
    await settle();

    expect(q('group-sheet-cancel')).toBeNull();
  });

  it('un membre qui n\'est pas le créateur ne peut pas annuler', async () => {
    const { settle, q } = render(detail({ isMine: false }));
    await settle();

    expect(q('group-sheet-cancel')).toBeNull();
  });

  it('un défi qu\'on ne peut plus lire le dit', async () => {
    const { settle, q } = render(null);
    await settle();

    expect(q('group-sheet-unavailable')).not.toBeNull();
  });
});

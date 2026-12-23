import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { DeletePlaylistSheetComponent } from './delete-playlist-sheet.component';

describe('DeletePlaylistSheetComponent', () => {
  async function render(api = new FakePlaylistsApi()) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideFakePlaylistsApi(api), { provide: DIALOG_DATA, useValue: { code: 'C1', title: 'Road trip' } }, { provide: DialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(DeletePlaylistSheetComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (testId: string): Promise<void> => {
      el.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`)!.click();
      await flushMicrotasks();
      fixture.detectChanges();
    };
    return { el, close, click, api };
  }

  it('sans rien d\'actif : une confirmation simple, qui supprime puis se ferme sur vrai', async () => {
    const { el, close, click, api } = await render();

    expect(api.calls).toEqual(['impact:C1']);
    expect(el.querySelector('[data-testid="delete-body"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="delete-warning"]')).toBeNull();
    expect(el.querySelector('[data-testid="delete-confirm"]')?.textContent).toContain('playlists.delete.confirm');
    await click('delete-confirm');

    expect(api.calls).toEqual(['impact:C1', 'delete:C1']);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('avec des liens actifs : l\'avertissement dit chaque conséquence, et « Supprimer quand même » supprime', async () => {
    const api = new FakePlaylistsApi();
    api.impactOutcome = { linksPlayed: 2, groupChallenges: 1, friendSessions: 3 };
    const { el, close, click } = await render(api);

    expect(el.querySelector('[data-testid="delete-warning"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="delete-links"]')?.textContent).toContain('playlists.delete.links.other');
    expect(el.querySelector('[data-testid="delete-groups"]')?.textContent).toContain('playlists.delete.groups.one');
    expect(el.querySelector('[data-testid="delete-sessions"]')?.textContent).toContain('playlists.delete.sessions.other');
    expect(el.querySelector('[data-testid="delete-confirm"]')?.textContent).toContain('playlists.delete.confirmAnyway');
    await click('delete-confirm');

    expect(close).toHaveBeenCalledWith(true);
  });

  it('ne dit que ce qui est concerné', async () => {
    const api = new FakePlaylistsApi();
    api.impactOutcome = { linksPlayed: 0, groupChallenges: 2, friendSessions: 0 };
    const { el } = await render(api);

    expect(el.querySelector('[data-testid="delete-links"]')).toBeNull();
    expect(el.querySelector('[data-testid="delete-groups"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="delete-sessions"]')).toBeNull();
  });

  it('« Annuler » ferme sans supprimer', async () => {
    const { close, click, api } = await render();

    await click('delete-cancel');

    expect(close).toHaveBeenCalledWith(false);
    expect(api.calls).toEqual(['impact:C1']);
  });

  it('une lecture qui échoue ne laisse que « Annuler » : on ne supprime pas sans avoir pu prévenir', async () => {
    const api = new FakePlaylistsApi();
    api.impactOutcome = null;
    const { el } = await render(api);

    expect(el.querySelector('[data-testid="delete-error"]')).not.toBeNull();
    expect(el.querySelector('[data-testid="delete-confirm"]')).toBeNull();
    expect(el.querySelector('[data-testid="delete-cancel"]')).not.toBeNull();
  });

  it('une suppression en échec reste ouverte et le dit', async () => {
    const api = new FakePlaylistsApi();
    api.deleteOutcome = { kind: 'error' };
    const { el, close, click } = await render(api);

    await click('delete-confirm');

    expect(close).not.toHaveBeenCalled();
    expect(el.querySelector('[data-testid="delete-error"]')).not.toBeNull();
    expect(el.querySelector<HTMLButtonElement>('[data-testid="delete-confirm"]')!.disabled).toBe(false);
  });

  it('une playlist déjà supprimée ailleurs se ferme comme une suppression réussie', async () => {
    const api = new FakePlaylistsApi();
    api.deleteOutcome = { kind: 'challenge_not_found' };
    const { close, click } = await render(api);

    await click('delete-confirm');

    expect(close).toHaveBeenCalledWith(true);
  });
});

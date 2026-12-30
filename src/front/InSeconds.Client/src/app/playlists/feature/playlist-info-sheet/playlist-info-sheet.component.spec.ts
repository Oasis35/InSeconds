import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { PlaylistKind } from '../../domain/my-playlists';
import { DeletePlaylistSheetComponent } from '../delete-playlist-sheet/delete-playlist-sheet.component';
import { ReportSheetComponent } from '../report-sheet/report-sheet.component';
import { PlaylistInfoSheetComponent } from './playlist-info-sheet.component';

describe('PlaylistInfoSheetComponent', () => {
  async function render(api = new FakePlaylistsApi(), kind: PlaylistKind = 'deezer', deleted = false) {
    const close = vi.fn();
    const openSheet = vi.fn(() => ({ closed: of(deleted) }));
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), provideFakePlaylistsApi(api), { provide: DIALOG_DATA, useValue: { code: 'C1', title: 'Road trip', seen: '12', all: false, kind } },
        { provide: DialogRef, useValue: { close } }, { provide: ModalService, useValue: { openSheet } },
      ],
    });
    const fixture = TestBed.createComponent(PlaylistInfoSheetComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    return { el: fixture.nativeElement as HTMLElement, close, openSheet, navigate };
  }

  it('dit le texte et se ferme sur « Fermer »', async () => {
    const { el, close } = await render();

    expect(el.textContent).toContain('Road trip');
    expect(el.querySelector('[data-testid="info-body"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="info-close"]')!.click();
    expect(close).toHaveBeenCalled();
  });

  it('« Signaler un problème » ouvre son panneau sur cette playlist, par-dessus : le « i » reste', async () => {
    const { el, close, openSheet } = await render();

    el.querySelector<HTMLButtonElement>('[data-testid="info-report"]')!.click();

    expect(openSheet).toHaveBeenCalledWith(ReportSheetComponent, expect.objectContaining({ data: { code: 'C1' } }));
    expect(close).not.toHaveBeenCalled();
  });

  it('montre dessous les titres indisponibles de cette playlist ; une lecture en échec garde le reste', async () => {
    const api = new FakePlaylistsApi();
    api.unavailableOutcome = { tracks: [{ artist: 'A', title: 'T', canFind: false }], announcedTracks: 5, sourceCapped: false };
    const { el } = await render(api);

    expect(api.calls).toEqual(['unavailable:C1']);
    expect(el.querySelectorAll('[data-testid="unavailable-row"]')).toHaveLength(1);

    TestBed.resetTestingModule();
    const failed = await render();
    expect(failed.el.querySelector('[data-testid="info-body"]')).not.toBeNull();
    expect(failed.el.querySelector('[data-testid="unavailable-row"]')).toBeNull();
  });

  it('« Modifier la liste » n\'est proposé que pour une playlist faite à la main, et ouvre l\'édition en fermant la fiche', async () => {
    const other = await render();
    expect(other.el.querySelector('[data-testid="info-edit"]')).toBeNull();

    TestBed.resetTestingModule();
    const { el, close, navigate } = await render(new FakePlaylistsApi(), 'hand');
    el.querySelector<HTMLButtonElement>('[data-testid="info-edit"]')!.click();

    expect(close).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith(['/playlists', 'C1', 'edit']);
  });

  it('« Supprimer cette playlist » ouvre la confirmation par-dessus ; annulée, la fiche reste', async () => {
    const { el, close, openSheet } = await render();

    el.querySelector<HTMLButtonElement>('[data-testid="info-delete"]')!.click();
    await flushMicrotasks();

    expect(openSheet).toHaveBeenCalledWith(DeletePlaylistSheetComponent, expect.objectContaining({ data: { code: 'C1', title: 'Road trip' } }));
    expect(close).not.toHaveBeenCalled();
  });

  it('une suppression confirmée ferme la fiche sur `deleted`', async () => {
    const { el, close } = await render(new FakePlaylistsApi(), 'deezer', true);

    el.querySelector<HTMLButtonElement>('[data-testid="info-delete"]')!.click();
    await flushMicrotasks();

    expect(close).toHaveBeenCalledWith('deleted');
  });
});

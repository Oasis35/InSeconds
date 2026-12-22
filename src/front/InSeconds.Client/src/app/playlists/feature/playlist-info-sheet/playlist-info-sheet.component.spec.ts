import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { PlaylistInfoSheetComponent } from './playlist-info-sheet.component';

describe('PlaylistInfoSheetComponent', () => {
  async function render(api = new FakePlaylistsApi()) {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideFakePlaylistsApi(api), { provide: DIALOG_DATA, useValue: { code: 'C1', title: 'Road trip', seen: '12', all: false } },
        { provide: DialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(PlaylistInfoSheetComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  it('dit le texte et se ferme sur « Fermer »', async () => {
    const { el, close } = await render();

    expect(el.textContent).toContain('Road trip');
    expect(el.querySelector('[data-testid="info-body"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="info-close"]')!.click();
    expect(close).toHaveBeenCalled();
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
});

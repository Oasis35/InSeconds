import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { ReplaceTrackSheetComponent } from './replace-track-sheet.component';

describe('ReplaceTrackSheetComponent', () => {
  it('cherche « artiste titre » et ferme avec le morceau choisi', async () => {
    const api = new FakePlaylistsApi();
    api.tracksOutcome = { kind: 'ok', hits: [{ deezerTrackId: 9, artist: 'Kavinsky', title: 'Nightcall', previewUrl: 'https://cdn.dzcdn.net/9.mp3' }] };
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideFakePlaylistsApi(api), { provide: DialogRef, useValue: { close } },
        { provide: DIALOG_DATA, useValue: { artist: 'Kavinsky', title: 'Nightcall', inList: new Set([1]) } }],
    });
    const fixture = TestBed.createComponent(ReplaceTrackSheetComponent);
    fixture.detectChanges();
    await flushMicrotasks();
    await fixture.whenStable();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('[data-testid="search-pick"]')!.click();

    expect(api.calls).toEqual(['tracks:Kavinsky Nightcall']);
    expect(el.querySelector('[data-testid="replace-lost"]')).not.toBeNull();
    expect(close).toHaveBeenCalledWith(expect.objectContaining({ deezerTrackId: 9 }));
  });
});

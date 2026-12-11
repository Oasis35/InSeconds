import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { CappedPlaylistSheetComponent } from './capped-playlist-sheet.component';

describe('CappedPlaylistSheetComponent', () => {
  function render() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: { announced: '1 500', limit: '1 200' } }, { provide: DialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(CappedPlaylistSheetComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  it('dit le texte et se ferme sur « Fermer »', () => {
    const { el, close } = render();

    expect(el.querySelector('[data-testid="capped-body"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="capped-close"]')!.click();
    expect(close).toHaveBeenCalled();
  });
});

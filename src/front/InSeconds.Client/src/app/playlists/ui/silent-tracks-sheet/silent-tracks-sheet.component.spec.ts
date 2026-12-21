import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SilentTracksSheetComponent } from './silent-tracks-sheet.component';

describe('SilentTracksSheetComponent', () => {
  function render() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: { silent: '12' } }, { provide: DialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(SilentTracksSheetComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  it('dit le texte et se ferme sur « Fermer »', () => {
    const { el, close } = render();

    expect(el.querySelector('[data-testid="silent-body"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="silent-close"]')!.click();
    expect(close).toHaveBeenCalled();
  });
});

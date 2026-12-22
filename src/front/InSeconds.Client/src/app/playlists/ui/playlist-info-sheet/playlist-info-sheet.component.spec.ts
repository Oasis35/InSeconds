import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlaylistInfoSheetComponent } from './playlist-info-sheet.component';

describe('PlaylistInfoSheetComponent', () => {
  function render() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: { title: 'Road trip', seen: '12', all: false } }, { provide: DialogRef, useValue: { close } }],
    });
    const fixture = TestBed.createComponent(PlaylistInfoSheetComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  it('dit le texte et se ferme sur « Fermer »', () => {
    const { el, close } = render();

    expect(el.textContent).toContain('Road trip');
    expect(el.querySelector('[data-testid="info-body"]')).not.toBeNull();
    el.querySelector<HTMLButtonElement>('[data-testid="info-close"]')!.click();
    expect(close).toHaveBeenCalled();
  });
});

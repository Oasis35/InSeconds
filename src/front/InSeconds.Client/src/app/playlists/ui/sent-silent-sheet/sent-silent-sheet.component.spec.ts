import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SentSilentSheetComponent } from './sent-silent-sheet.component';

describe('SentSilentSheetComponent', () => {
  function render(hand: boolean) {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: { count: 2, hand } }, { provide: DialogRef, useValue: { close } }] });
    const fixture = TestBed.createComponent(SentSilentSheetComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  it('« Tirer 5 autres » ferme avec le choix « redraw »', () => {
    const { el, close } = render(false);

    el.querySelector<HTMLButtonElement>('[data-testid="sent-silent-redraw"]')!.click();

    expect(close).toHaveBeenCalledWith('redraw');
    expect(el.querySelector('[data-testid="sent-silent-edit"]')).toBeNull();
  });

  it('une playlist à la main propose aussi « Modifier la playlist »', () => {
    const { el, close } = render(true);

    el.querySelector<HTMLButtonElement>('[data-testid="sent-silent-edit"]')!.click();

    expect(close).toHaveBeenCalledWith('edit');
  });
});

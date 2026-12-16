import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { GroupSheetComponent } from './group-sheet.component';

describe('GroupSheetComponent', () => {
  function render() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: DIALOG_DATA, useValue: [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }, { groupId: 8, name: 'Famille', busy: true, proposed: false }] },
        { provide: DialogRef, useValue: { close } },
      ],
    });
    const fixture = TestBed.createComponent(GroupSheetComponent);
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, close };
  }

  it('liste les groupes, ferme sur l\'identifiant choisi et désactive un groupe occupé', () => {
    const { el, close } = render();
    const options = el.querySelectorAll<HTMLButtonElement>('[data-testid="group-sheet-option"]');

    expect(options).toHaveLength(2);
    expect(options[1].disabled).toBe(true);
    options[0].click();
    expect(close).toHaveBeenCalledWith(7);
  });
});

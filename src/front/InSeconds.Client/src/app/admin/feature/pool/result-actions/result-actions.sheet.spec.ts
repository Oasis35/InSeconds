import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { deezerResult } from '../../../data-access/testing/fake-catalogue-api';
import { ResultActionsSheet } from './result-actions.sheet';

describe('ResultActionsSheet', () => {
  let dialog: { close: ReturnType<typeof vi.fn> };

  function open() {
    dialog = { close: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: DIALOG_DATA, useValue: deezerResult() },
        { provide: DialogRef, useValue: dialog },
      ],
    });
    const fixture = TestBed.createComponent(ResultActionsSheet);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('nomme le morceau et propose deux choix, chacun avec sa phrase', () => {
    const element = open();

    expect(element.textContent).toContain('E2E Artist - E2E Track');
    expect(element.querySelector('[data-testid="result-action-pool"]')?.textContent).toContain('admin.addPanel.sheet.poolHint');
    expect(element.querySelector('[data-testid="result-action-vote"]')?.textContent).toContain('admin.addPanel.sheet.voteHint');
  });

  it('se ferme sur le choix : « pool » ou « vote »', () => {
    const element = open();

    element.querySelector<HTMLButtonElement>('[data-testid="result-action-pool"]')!.click();
    expect(dialog.close).toHaveBeenLastCalledWith('pool');

    element.querySelector<HTMLButtonElement>('[data-testid="result-action-vote"]')!.click();
    expect(dialog.close).toHaveBeenLastCalledWith('vote');
  });
});

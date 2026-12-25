import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { query } from '../testing/dom';
import { NotificationPromptDialog } from './notification-prompt.dialog';

describe('NotificationPromptDialog', () => {
  function render() {
    const accept = vi.fn();
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: DIALOG_DATA, useValue: { accept } }, { provide: DialogRef, useValue: { close, containerInstance: null } }],
    });
    const fixture = TestBed.createComponent(NotificationPromptDialog);
    fixture.detectChanges();
    return { fixture, accept, close };
  }

  it('active puis se ferme', () => {
    const { fixture, accept, close } = render();

    query<HTMLButtonElement>(fixture, '[data-testid="prompt-accept"]')!.click();

    expect(accept).toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });

  it('« Plus tard » ferme sans rien activer', () => {
    const { fixture, accept, close } = render();

    query<HTMLButtonElement>(fixture, '[data-testid="prompt-later"]')!.click();

    expect(accept).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalled();
  });
});

import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { WelcomeDialogComponent } from './welcome-dialog.component';

describe('WelcomeDialogComponent', () => {
  function render() {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' }), { provide: DialogRef, useValue: { close, disableClose: false, containerInstance: null } }] });
    const fixture = TestBed.createComponent(WelcomeDialogComponent);
    fixture.detectChanges();
    return { close, element: fixture.nativeElement as HTMLElement };
  }

  it('dit pourquoi l\'écran est là et mène à proposer', () => {
    const { close, element } = render();

    expect(element.querySelector('h2')!.textContent).toContain('contribution.welcome.title');
    expect(element.textContent).toContain('contribution.welcome.intro');
    expect(element.textContent).toContain('contribution.welcome.vote');
    element.querySelector<HTMLButtonElement>('[data-testid="welcome-propose"]')!.click();

    expect(close).toHaveBeenCalledWith(true);
  });
});

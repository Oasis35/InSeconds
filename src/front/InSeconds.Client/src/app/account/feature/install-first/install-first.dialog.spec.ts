import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { InstallFirstDialog } from './install-first.dialog';

describe('InstallFirstDialog', () => {
  it("montre les étapes d'installation et se ferme", () => {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), { provide: DialogRef, useValue: { close, containerInstance: null } }] });
    const fixture = TestBed.createComponent(InstallFirstDialog);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-testid="install-steps"]')).not.toBeNull();
    [...host.querySelectorAll('button')].at(-1)!.click();
    expect(close).toHaveBeenCalled();
  });
});

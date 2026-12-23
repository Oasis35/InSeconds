import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { LegacyUrlNoticeComponent } from './legacy-url-notice.component';

describe('LegacyUrlNoticeComponent', () => {
  it("annonce la nouvelle adresse et ferme la fenêtre sur « J'ai compris »", () => {
    const close = vi.fn();
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' }), { provide: DialogRef, useValue: { close, containerInstance: null } }] });
    const fixture = TestBed.createComponent(LegacyUrlNoticeComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.textContent).toContain('inseconds.cc');
    element.querySelector<HTMLButtonElement>('button[appButton]')!.click();

    expect(close).toHaveBeenCalledTimes(1);
  });
});

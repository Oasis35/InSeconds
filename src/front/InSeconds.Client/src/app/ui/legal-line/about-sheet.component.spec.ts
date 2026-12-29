import { DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AboutSheetComponent } from './about-sheet.component';

describe('AboutSheetComponent', () => {
  function render() {
    const close = vi.fn();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), provideTranslateService({ fallbackLang: 'fr' }), { provide: DialogRef, useValue: { close, disableClose: false, containerInstance: null } }],
    });
    const fixture = TestBed.createComponent(AboutSheetComponent);
    fixture.detectChanges();
    return { close, links: [...(fixture.nativeElement as HTMLElement).querySelectorAll('a')] };
  }

  it('porte le contact, les mentions légales et la confidentialité', () => {
    const { links } = render();

    expect(links.map(a => a.getAttribute('href'))).toEqual(['mailto:contact@inseconds.cc', '/legal', '/privacy']);
  });

  it('se ferme au toucher d\'une page légale', () => {
    const { close, links } = render();

    links[1].click();
    links[2].click();

    expect(close).toHaveBeenCalledTimes(2);
  });
});

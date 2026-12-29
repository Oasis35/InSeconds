import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ModalService } from '../modal/modal.service';
import { AboutSheetComponent } from './about-sheet.component';
import { HomeLegalLineComponent } from './home-legal-line.component';

describe('HomeLegalLineComponent', () => {
  function render() {
    const openSheet = vi.fn();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' }), { provide: ModalService, useValue: { openSheet } }] });
    const fixture = TestBed.createComponent(HomeLegalLineComponent);
    fixture.detectChanges();
    return { element: fixture.nativeElement as HTMLElement, openSheet };
  }

  it('porte « Règles », puis les réseaux dans un nouvel onglet, chacun nommé', () => {
    const { element } = render();
    const links = [...element.querySelectorAll('a')];

    expect(links.map(a => a.getAttribute('href'))).toEqual(['/how-it-works', 'https://www.instagram.com/inseconds.cc/', 'https://github.com/Oasis35/InSeconds', 'https://www.linkedin.com/in/crageau']);
    for (const network of links.slice(1)) {
      expect(network.target).toBe('_blank');
      expect(network.rel).toContain('noopener');
      expect(network.getAttribute('aria-label')).toMatch(/^ui\.legalLine\./);
    }
  });

  it('« À propos » ouvre le panneau du contact et des pages légales', () => {
    const { element, openSheet } = render();

    element.querySelector<HTMLButtonElement>('[data-testid="about-open"]')!.click();

    expect(openSheet).toHaveBeenCalledExactlyOnceWith(AboutSheetComponent);
  });

  it('offre des cibles de 44 px', () => {
    const { element } = render();

    for (const target of element.querySelectorAll('a, button')) expect(target.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
  });
});

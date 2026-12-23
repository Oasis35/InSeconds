import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { NotFoundPage } from './not-found.page';

describe('NotFoundPage', () => {
  it("a un seul titre h1 et un lien de retour vers l'accueil", () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(NotFoundPage);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    expect(element.querySelectorAll('h1')).toHaveLength(1);
    expect(element.textContent).toContain('404');
    expect(element.querySelector('a[href="/"]')).not.toBeNull();
  });
});

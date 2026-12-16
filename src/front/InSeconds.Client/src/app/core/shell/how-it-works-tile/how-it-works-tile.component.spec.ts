import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { HowItWorksTileComponent } from './how-it-works-tile.component';

describe('HowItWorksTileComponent', () => {
  it('est un lien d\'une ligne vers la page des règles, en contour neutre', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(HowItWorksTileComponent);
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('[data-testid="how-it-works-tile"]')!;

    expect(link.getAttribute('href')).toBe('/how-it-works');
    expect(link.textContent).toContain('shell.howItWorks.tile');
    expect(link.style.border).toContain('--border-neutral');
  });
});

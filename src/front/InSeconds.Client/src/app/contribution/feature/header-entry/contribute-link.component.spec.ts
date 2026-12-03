import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ContributeLinkComponent } from './contribute-link.component';

describe('ContributeLinkComponent', () => {
  it('mène à /contribuer et se nomme « Contribuer » pour les lecteurs d\'écran', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(ContributeLinkComponent);
    fixture.detectChanges();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a')!;
    expect(link.getAttribute('href')).toBe('/contribuer');
    expect(link.getAttribute('aria-label')).toBe('contribution.header.label');
  });

  it('ne met ni lueur ni dégradé, comme « Admin »', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(ContributeLinkComponent);
    fixture.detectChanges();

    const style = getComputedStyle((fixture.nativeElement as HTMLElement).querySelector('a')!);
    expect(style.boxShadow).toBe('none');
    expect(style.backgroundImage).toBe('none');
  });
});

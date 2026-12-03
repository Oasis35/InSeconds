import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { EnvBannerComponent } from './env-banner.component';

describe('EnvBannerComponent', () => {
  function render(environmentName: string): HTMLElement {
    TestBed.configureTestingModule({
      imports: [EnvBannerComponent],
      providers: [provideTranslateService()],
    });
    const fixture = TestBed.createComponent(EnvBannerComponent);
    fixture.componentRef.setInput('environmentName', environmentName);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('affiche le bandeau DEV sur le staging', () => {
    const banner = render('staging').querySelector('[data-testid="env-banner"]');
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toContain('DEV');
  });

  it('pose has-env-banner sur <html> tant que le bandeau est là (hauteur retranchée des pages plein écran)', () => {
    render('staging');
    TestBed.tick();
    expect(document.documentElement.classList.contains('has-env-banner')).toBe(true);
  });

  it('ne pose pas has-env-banner hors staging', () => {
    render('production');
    TestBed.tick();
    expect(document.documentElement.classList.contains('has-env-banner')).toBe(false);
  });

  for (const name of ['production', 'development', 'e2e']) {
    it(`n'affiche rien en ${name}`, () => {
      expect(render(name).querySelector('[data-testid="env-banner"]')).toBeNull();
    });
  }
});

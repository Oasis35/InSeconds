import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { SourceCountComponent } from './source-count.component';

describe('SourceCountComponent', () => {
  function render(found: number, read: number, capped = false) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(SourceCountComponent);
    fixture.componentRef.setInput('found', found);
    fixture.componentRef.setInput('read', read);
    fixture.componentRef.setInput('capped', capped);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const info = () => el.querySelector<HTMLButtonElement>('[data-testid="source-info"]')!;
    return { fixture, el, info };
  }

  it('montre le chiffre et la barre, sans explication tant qu\'on ne touche pas le « i »', () => {
    const { el, info } = render(82, 100);

    expect(el.querySelector('[data-testid="source-count"]')?.textContent).toContain('playlists.source.found');
    expect(el.querySelector<HTMLElement>('.h-full')?.style.width).toBe('82%');
    expect(el.querySelector('[data-testid="source-explain"]')).toBeNull();
    expect(info().getAttribute('aria-expanded')).toBe('false');
  });

  it('le « i » déplie l\'explication des morceaux perdus, puis la referme', () => {
    const { fixture, el, info } = render(82, 100);

    info().click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="source-explain"]')?.textContent).toContain('playlists.source.convert');
    expect(info().getAttribute('aria-expanded')).toBe('true');

    info().click();
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="source-explain"]')).toBeNull();
  });

  it('dit le plafond de 100 seulement quand Spotify a rendu son maximum', () => {
    const capped = render(82, 100, true);
    capped.info().click();
    capped.fixture.detectChanges();
    expect(capped.el.querySelector('[data-testid="source-cap"]')).not.toBeNull();

    TestBed.resetTestingModule();
    const small = render(30, 40, false);
    small.info().click();
    small.fixture.detectChanges();
    expect(small.el.querySelector('[data-testid="source-cap"]')).toBeNull();
  });

  it('une playlist vide de morceaux ne casse pas la barre', () => {
    const { el } = render(0, 0);

    expect(el.querySelector<HTMLElement>('.h-full')?.style.width).toBe('0%');
  });
});

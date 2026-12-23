import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { BrandComponent } from './brand.component';

@Component({
  imports: [BrandComponent],
  template: `<app-brand><a brandRight>avatar</a></app-brand>`,
})
class Host {}

describe('BrandComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));
  afterEach(() => vi.useRealTimers());

  it('pose le bonnet de Noël sur la barre du logo le 17 décembre', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00') });
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.brand-slash [data-testid="santa-hat"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.brand-slash')?.textContent).toBe('//');
  });

  it('ne pose pas le bonnet le 26 décembre', () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T00:00:00') });
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="santa-hat"]')).toBeNull();
  });

  it('pose la pastille 2026 et fait clignoter les barres le 31 décembre sur l\'accueil', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T10:00:00') });
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.componentRef.setInput('lively', true);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="new-year-year"]')?.textContent).toBe('2026');
    expect(element.querySelectorAll('.brand-slash .blink-a, .brand-slash .blink-b')).toHaveLength(2);
    expect(element.querySelector('.brand-slash')?.textContent).toBe('//');
  });

  it('pose la pastille fixe, barres immobiles, hors accueil le 2 janvier', () => {
    vi.useFakeTimers({ now: new Date('2027-01-02T10:00:00') });
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="new-year-year"]')?.textContent).toBe('2027');
    expect(element.querySelector('.blink-a')).toBeNull();
    expect(element.querySelector('[data-testid="new-year-greeting"]')).toBeNull();
  });

  it('ne pose aucune pastille le 6 janvier', () => {
    vi.useFakeTimers({ now: new Date('2027-01-06T00:00:00') });
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="new-year-badge"]')).toBeNull();
  });

  it('affiche le titre IN//SECONDS dans un h1', () => {
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1')?.textContent?.replace(/\s+/g, '')).toBe('IN//SECONDS');
  });

  it('pose ce que la page projette à droite du titre', () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('[data-testid="brand-right"] a')?.textContent).toBe('avatar');
  });

  it('allume les deux barres du logo en tube', () => {
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.brand-slash')?.textContent).toBe('//');
  });

  it('reste en haut au défilement, sans fond flouté', () => {
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(getComputedStyle(host).position).toBe('sticky');
    expect(host.innerHTML).not.toContain('backdrop-filter');
  });

  it('cache le contenu qui passe dessous par un exemplaire du décor, sans gêner les touchers', () => {
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    const veil = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.brand-veil')!;
    expect(veil.querySelectorAll('.da-grid')).toHaveLength(1);
    expect(getComputedStyle(veil).maskImage).toContain('linear-gradient');
    expect(getComputedStyle(veil).pointerEvents).toBe('none');
  });

  it('fait neiger dans l\'en-tête comme dans le fond, sur l\'accueil seulement', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00') });
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="snowfall"]')).toBeNull();
    fixture.componentRef.setInput('lively', true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="snowfall"]')).not.toBeNull();
  });
});

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BrandComponent } from './brand.component';

@Component({
  imports: [BrandComponent],
  template: `<app-brand><a brandRight>avatar</a></app-brand>`,
})
class Host {}

describe('BrandComponent', () => {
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

  it('défile avec la page : ni barre collante ni fond flouté', () => {
    const fixture = TestBed.createComponent(BrandComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(getComputedStyle(host).position).not.toBe('sticky');
    expect(host.innerHTML).not.toContain('backdrop-filter');
  });
});

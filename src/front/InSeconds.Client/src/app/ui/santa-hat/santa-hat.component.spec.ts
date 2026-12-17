import { TestBed } from '@angular/core/testing';
import { SantaHatComponent } from './santa-hat.component';

describe('SantaHatComponent', () => {
  it('dessine un bonnet décoratif, caché des lecteurs d’écran', () => {
    const fixture = TestBed.createComponent(SantaHatComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.getAttribute('aria-hidden')).toBe('true');
    expect(host.querySelector('svg')).not.toBeNull();
  });

  it('prend la largeur demandée', () => {
    const fixture = TestBed.createComponent(SantaHatComponent);
    fixture.componentRef.setInput('width', 44);
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('svg')?.getAttribute('width')).toBe('44');
  });
});

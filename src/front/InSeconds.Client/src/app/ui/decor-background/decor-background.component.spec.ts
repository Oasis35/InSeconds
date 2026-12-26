import { TestBed } from '@angular/core/testing';
import { DecorBackgroundComponent } from './decor-background.component';

describe('DecorBackgroundComponent', () => {
  it('ne pose qu’une grille, dans un décor fixe de la hauteur de la fenêtre', () => {
    const fixture = TestBed.createComponent(DecorBackgroundComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelectorAll('.da-grid')).toHaveLength(1);
    expect(getComputedStyle(host).position).toBe('fixed');
    expect(host.getBoundingClientRect().height).toBe(window.innerHeight);
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });
});

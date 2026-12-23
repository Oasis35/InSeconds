import { TestBed } from '@angular/core/testing';
import { PlayerIconComponent } from './player-icon.component';

describe('PlayerIconComponent', () => {
  function render(name: 'flame' | 'snowflake', size?: string): SVGElement {
    const fixture = TestBed.createComponent(PlayerIconComponent);
    fixture.componentRef.setInput('name', name);
    if (size) fixture.componentRef.setInput('size', size);
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector('svg')!;
  }

  it('dessine une flamme pleine ou un flocon en traits, masqués aux lecteurs d\'écran', () => {
    const flame = render('flame');
    expect(flame.getAttribute('fill')).toBe('currentColor');
    expect(flame.getAttribute('aria-hidden')).toBe('true');

    TestBed.resetTestingModule();
    expect(render('snowflake').getAttribute('fill')).toBe('none');
  });

  it('prend la taille demandée', () => {
    expect(render('flame', '20px').getAttribute('width')).toBe('20px');
  });
});

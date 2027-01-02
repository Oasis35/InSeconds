import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GrowDirective } from './grow.directive';

@Component({
  imports: [GrowDirective],
  template: `<div appGrow="up" data-testid="parts"><i data-grow></i><b></b><i data-grow></i></div><p appGrow="draw">courbe</p>`,
})
class HostComponent {}

describe('GrowDirective', () => {
  const flag = globalThis.window as { __disableAnimations?: boolean };
  afterEach(() => delete flag.__disableAnimations);

  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    TestBed.tick();
    const styled = (selector: string) => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector)].map(x => x.getAttribute('style') !== null);
    return { fixture, styled };
  }

  it('prépare ses éléments marqués, ou lui-même s\'il n\'en a pas', () => {
    const { fixture, styled } = render();
    expect(styled('i')).toEqual([true, true]);
    expect(styled('b')).toEqual([false]);
    expect(styled('p')).toEqual([true]);
    expect(() => fixture.destroy()).not.toThrow();
  });

  it('en mouvement réduit, ne touche à rien', () => {
    flag.__disableAnimations = true;
    const { styled } = render();
    expect([...styled('i'), ...styled('p')]).toEqual([false, false, false]);
  });
});

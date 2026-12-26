import { TestBed } from '@angular/core/testing';
import { ImportRingComponent } from './import-ring.component';

describe('ImportRingComponent', () => {
  function render(ratio: number | null): HTMLElement {
    const fixture = TestBed.createComponent(ImportRingComponent);
    fixture.componentRef.setInput('ratio', ratio);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('se remplit avec la part faite', () => {
    const el = render(0.5);
    const [dash, length] = el.querySelector('[data-testid="import-ring-value"]')!.getAttribute('stroke-dasharray')!.split(' ').map(Number);
    expect(dash / length).toBeCloseTo(0.5);
    expect(el.querySelector('svg')!.classList.contains('motion-safe:animate-spin')).toBe(false);
  });

  it('tourne sans part à mesurer', () => {
    expect(render(null).querySelector('svg')!.classList.contains('motion-safe:animate-spin')).toBe(true);
  });
});

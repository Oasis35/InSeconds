import { TestBed } from '@angular/core/testing';
import { StatRingComponent } from './stat-ring.component';

describe('StatRingComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(StatRingComponent);
    for (const [name, value] of Object.entries({ value: 12, label: 'Série', ...inputs })) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { el, ring: el.querySelector<HTMLElement>('[data-testid="stat-ring"]')! };
  }

  it('sans part, un disque : le chiffre et son libellé, sans mention', () => {
    const { el, ring } = render();

    expect(ring.classList).toContain('stat-shape--count');
    expect(el.querySelector('[data-testid="stat-value"]')?.textContent).toBe('12');
    expect(el.textContent).toContain('Série');
    expect(el.querySelector('[data-testid="stat-sub"]')).toBeNull();
  });

  it('avec une part, un anneau rempli d’autant, et sa mention', () => {
    const { el, ring } = render({ ratio: 0.25, sub: 'sur 5 000' });

    expect(ring.classList).not.toContain('stat-shape--count');
    expect(ring.style.getPropertyValue('--ratio')).toBe('25%');
    expect(el.querySelector('[data-testid="stat-sub"]')?.textContent).toBe('sur 5 000');
  });

  it('la part reste entre zéro et un', () => {
    expect(render({ ratio: 3 }).ring.style.getPropertyValue('--ratio')).toBe('100%');
  });
});

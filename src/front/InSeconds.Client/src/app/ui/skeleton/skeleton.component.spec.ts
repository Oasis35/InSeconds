import { TestBed } from '@angular/core/testing';
import { SkeletonComponent } from './skeleton.component';

describe('SkeletonComponent', () => {
  function render(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(SkeletonComponent);
    fixture.componentRef.setInput('label', 'Chargement…');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }
  const lines = (element: HTMLElement) => element.querySelectorAll('[data-testid="skeleton-line"]').length;

  it.each(['list', 'calendar', 'profile'])('%s : le texte pour les lecteurs d\'écran, la forme cachée pour eux', shape => {
    const element = render({ shape });
    expect(element.querySelector('[role="status"]')?.textContent).toBe('Chargement…');
    expect(element.querySelector('.wait')?.getAttribute('aria-hidden')).toBe('true');
    expect(element.querySelectorAll('.wait i').length).toBeGreaterThan(3);
  });

  it('une liste prend le nombre de lignes attendu, entre une et huit', () => {
    expect([4, 2, 0, 40].map(rows => lines(render({ shape: 'list', rows })))).toEqual([4, 2, 1, 8]);
  });
});

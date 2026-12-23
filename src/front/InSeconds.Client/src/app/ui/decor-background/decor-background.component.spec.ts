import { TestBed } from '@angular/core/testing';
import { DecorBackgroundComponent } from './decor-background.component';

describe('DecorBackgroundComponent', () => {
  afterEach(() => vi.useRealTimers());
  const render = (snow: boolean) => {
    const fixture = TestBed.createComponent(DecorBackgroundComponent);
    fixture.componentRef.setInput('snow', snow);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  };

  it('fait neiger le 17 décembre quand l’écran le demande', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00') });
    expect(render(true).querySelector('[data-testid="snowfall"]')).not.toBeNull();
  });

  it('ne fait pas neiger sans demande (manche, admin)', () => {
    vi.useFakeTimers({ now: new Date('2026-12-17T10:00:00') });
    expect(render(false).querySelector('[data-testid="snowfall"]')).toBeNull();
  });

  it('ne fait plus neiger le 26 décembre', () => {
    vi.useFakeTimers({ now: new Date('2026-12-26T00:00:00') });
    expect(render(true).querySelector('[data-testid="snowfall"]')).toBeNull();
  });

  it('ne pose qu’une grille, dans un décor fixe de la hauteur de la fenêtre', () => {
    const host = render(false);
    expect(host.querySelectorAll('.da-grid')).toHaveLength(1);
    expect(getComputedStyle(host).position).toBe('fixed');
    expect(host.getBoundingClientRect().height).toBe(window.innerHeight);
    expect(host.getAttribute('aria-hidden')).toBe('true');
  });
});

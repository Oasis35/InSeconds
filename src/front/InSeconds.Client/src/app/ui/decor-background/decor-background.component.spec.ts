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

  it('ne pose jamais qu’une grille, effacée sous l’en-tête quand l’écran le demande (l’accueil)', () => {
    const fixture = TestBed.createComponent(DecorBackgroundComponent);
    fixture.detectChanges();
    const grids = () => (fixture.nativeElement as HTMLElement).querySelectorAll('.da-grid');
    expect(grids()).toHaveLength(1);
    expect(grids()[0].classList.contains('da-grid--faded')).toBe(false);

    fixture.componentRef.setInput('faded', true);
    fixture.detectChanges();

    expect(grids()).toHaveLength(1);
    expect(grids()[0].classList.contains('da-grid--faded')).toBe(true);
  });
});

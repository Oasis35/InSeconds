import { TestBed } from '@angular/core/testing';
import { SparkleBurstComponent } from './sparkle-burst.component';

/** Monte la gerbe sous une horloge factice et laisse passer ce délai. */
function run(ms: number): HTMLElement {
  vi.useFakeTimers();
  const fixture = TestBed.createComponent(SparkleBurstComponent);
  fixture.detectChanges();
  vi.advanceTimersByTime(ms);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SparkleBurstComponent', () => {
  afterEach(() => vi.useRealTimers());

  it('tire une gerbe de vingt traits après son délai, puis la retire', () => {
    vi.useFakeTimers();
    const fixture = TestBed.createComponent(SparkleBurstComponent);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelectorAll('.sp')).toHaveLength(0);

    vi.advanceTimersByTime(900);
    fixture.detectChanges();
    expect(element.querySelectorAll('.sp')).toHaveLength(20);

    vi.advanceTimersByTime(5000);
    fixture.detectChanges();
    expect(element.querySelectorAll('.shot').length).toBeLessThanOrEqual(4);
  });

  it('place chaque gerbe dans le ciel autour du logo, avec une taille et un tour tirés au hasard', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const element = run(900);
    const transform = (element.querySelector('.shot') as HTMLElement).style.transform;
    expect(transform).toContain('translate(0px, 28px)');
    expect(transform).toContain('rotate(45deg)');
    expect(transform).toContain('scale(1.2)');
  });

  it('s\'arrête après vingt-quatre gerbes', () => {
    const element = run(60_000);
    expect(element.querySelectorAll('.sp')).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});

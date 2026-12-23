import { TestBed } from '@angular/core/testing';
import { LiveClockComponent } from './live-clock.component';

describe('LiveClockComponent', () => {
  const nextFrames = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));

  function render(seconds: number, total: number) {
    const fixture = TestBed.createComponent(LiveClockComponent);
    const set = (value: number) => { fixture.componentRef.setInput('seconds', value); fixture.detectChanges(); };
    fixture.componentRef.setInput('total', total);
    fixture.componentRef.setInput('size', 150);
    set(seconds);
    const el = fixture.nativeElement as HTMLElement;
    /** La part de l'anneau encore pleine. */
    const share = () => 1 - Number(el.querySelectorAll('circle')[1].style.strokeDashoffset);
    return { el, fixture, set, share, text: () => el.textContent?.trim() };
  }

  beforeEach(() => void vi.useFakeTimers({ toFake: ['performance'] }));
  afterEach(() => {
    vi.useRealTimers();
    delete (window as { __disableAnimations?: boolean }).__disableAnimations;
  });

  it('montre les secondes arrondies au-dessus et un anneau à la part qui reste', () => {
    const { el, share, text } = render(29.2, 60);
    expect(text()).toBe('30');
    expect(el.style.width).toBe('150px');
    expect(share()).toBeCloseTo(29.2 / 60, 3);
  });

  it('un décompte plein commence à son nombre de secondes', () => {
    expect(render(5, 5).text()).toBe('5');
  });

  it('avance à chaque image, sans attendre la valeur suivante', async () => {
    const { share } = render(5, 5);
    vi.advanceTimersByTime(100);
    await nextFrames();
    expect(share()).toBeCloseTo(4.9 / 5, 3);
  });

  it('rattrape un petit écart du réseau sans saut, et suit un nouveau décompte tout de suite', () => {
    const { set, share } = render(3, 5);
    set(3.3);
    expect(share()).toBeCloseTo(3.03 / 5, 3);
    set(5);
    expect(share()).toBeCloseTo(1, 3);
  });

  it('écoulé, montre zéro même avec un écart pas encore rattrapé', () => {
    const { set, share, text } = render(1, 5);
    set(0.7);
    vi.advanceTimersByTime(700);
    set(0);
    expect(text()).toBe('0');
    expect(share()).toBeCloseTo(0, 5);
  });

  it('retiré de l\'écran, ne tourne plus', async () => {
    const { fixture, share } = render(5, 5);
    await nextFrames();
    fixture.destroy();
    const last = share();
    vi.advanceTimersByTime(1000);
    await nextFrames();
    expect(share()).toBe(last);
  });

  it('en mouvement réduit, n\'avance qu\'aux valeurs reçues', async () => {
    (window as { __disableAnimations?: boolean }).__disableAnimations = true;
    const { share } = render(5, 5);
    vi.advanceTimersByTime(1000);
    await nextFrames();
    expect(share()).toBe(1);
  });
});

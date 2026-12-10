import { TestBed } from '@angular/core/testing';
import { PreviewPlayButtonComponent } from './preview-play-button.component';

describe('PreviewPlayButtonComponent', () => {
  function render(playing: boolean) {
    const fixture = TestBed.createComponent(PreviewPlayButtonComponent);
    fixture.componentRef.setInput('playing', playing);
    fixture.componentRef.setInput('label', 'Écouter');
    const toggles: number[] = [];
    fixture.componentInstance.toggled.subscribe(() => toggles.push(1));
    fixture.detectChanges();
    return { el: fixture.nativeElement as HTMLElement, toggles };
  }

  it('montre ▶ à l\'arrêt, ⏸ en lecture, et le libellé aux lecteurs d\'écran', () => {
    const stopped = render(false).el.querySelector('button')!;
    const playing = render(true).el.querySelector('button')!;

    expect(stopped.getAttribute('aria-pressed')).toBe('false');
    expect(stopped.getAttribute('aria-label')).toBe('Écouter');
    expect(stopped.querySelectorAll('rect')).toHaveLength(0);
    expect(playing.getAttribute('aria-pressed')).toBe('true');
    expect(playing.querySelectorAll('rect')).toHaveLength(2);
  });

  it('un tap annonce « toggled »', () => {
    const { el, toggles } = render(false);

    el.querySelector('button')!.click();

    expect(toggles).toHaveLength(1);
  });
});

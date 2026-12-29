import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HelpBubbleComponent } from './help-bubble.component';

@Component({ imports: [HelpBubbleComponent], template: '<div class="relative"><app-help-bubble label="Aide">Le texte</app-help-bubble></div><p>ailleurs</p>' })
class HostComponent {}

describe('HelpBubbleComponent', () => {
  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const button = el.querySelector<HTMLButtonElement>('[data-testid="help-toggle"]')!;
    const bubble = () => el.querySelector<HTMLElement>('[data-testid="help-bubble"]');
    const act = (action: () => void) => { action(); fixture.detectChanges(); };
    return { el, button, bubble, act };
  }

  it('reste fermée jusqu\'au toucher du « ? », puis montre le contenu projeté', () => {
    const { button, bubble, act } = render();
    expect(bubble()).toBeNull();
    expect(button.getAttribute('aria-label')).toBe('Aide');

    act(() => button.click());

    expect(bubble()!.textContent).toContain('Le texte');
    expect(button.getAttribute('aria-expanded')).toBe('true');
  });

  it('se referme par le « ? », par un toucher ailleurs et par Échap', () => {
    const { el, button, bubble, act } = render();
    document.body.append(el);

    act(() => button.click());
    act(() => button.click());
    expect(bubble()).toBeNull();

    act(() => button.click());
    act(() => el.querySelector('p')!.click());
    expect(bubble()).toBeNull();

    act(() => button.click());
    act(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
    expect(bubble()).toBeNull();
    el.remove();
  });
});

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { BlockTileComponent } from './block-tile.component';

describe('BlockTileComponent', () => {
  function render(inputs: Record<string, unknown>): HTMLElement {
    const fixture = TestBed.createComponent(BlockTileComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('montre un mot et un chiffre, à la couleur de celui dont parle le bloc', () => {
    const element = render({ top: 'joué', value: '2/5', tone: 'others' });

    expect(element.textContent).toContain('joué');
    expect(element.querySelector('[data-testid="block-tile-value"]')?.textContent).toBe('2/5');
    expect(element.style.getPropertyValue('--tone')).toBe('var(--rgb-violet)');
  });

  it("n'est lue que si elle porte une phrase", () => {
    const mute = render({ top: 'à jouer', value: 5 });
    expect(mute.getAttribute('aria-hidden')).toBe('true');
    expect(mute.hasAttribute('role')).toBe(false);

    const read = render({ top: 'joué', value: '2/5', label: '2 sur 5 ont joué' });
    expect(read.getAttribute('role')).toBe('img');
    expect(read.getAttribute('aria-label')).toBe('2 sur 5 ont joué');
    expect(read.hasAttribute('aria-hidden')).toBe(false);
  });

  it.each([['23', 22], ['12 j', 17], ['19/23', 15]])('un long chiffre rétrécit pour tenir dans la tuile : %s', (value, size) => {
    const element = render({ top: 'joués', value });
    document.body.append(element);
    const number = element.querySelector<HTMLElement>('[data-testid="block-tile-value"]')!;

    expect(number.className).toContain(`text-[${size}px]`);
    expect(number.getBoundingClientRect().width).toBeLessThanOrEqual(52);
    element.remove();
  });
});

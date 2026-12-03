import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CountChipComponent } from './count-chip.component';

@Component({
  imports: [CountChipComponent],
  template: `<button type="button" appCountChip [active]="active()" (click)="clicks = clicks + 1">Testeurs · 3</button>`,
})
class HostComponent {
  readonly active = signal(false);
  clicks = 0;
}

describe('CountChipComponent', () => {
  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    return { fixture, button };
  }

  it('affiche son contenu et n\'est pas appuyée par défaut', () => {
    const { button } = render();
    expect(button.textContent).toContain('Testeurs · 3');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('marque l\'état actif par aria-pressed et un filet plus net', () => {
    const { fixture, button } = render();
    fixture.componentInstance.active.set(true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.style.border).toContain('var(--border-strong)');
  });

  it('laisse passer le clic au parent', () => {
    const { fixture, button } = render();
    button.click();
    expect(fixture.componentInstance.clicks).toBe(1);
  });
});

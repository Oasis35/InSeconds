import { Component, signal } from '@angular/core';
import { renderHost } from '../testing/host';
import { CardFigure, FiguresCardComponent } from './figures-card.component';

@Component({
  imports: [FiguresCardComponent],
  template: `<app-figures-card titleKey="t" [figures]="figures()" [detail]="detail()" [open]="open()" [errorKey]="error()" (opened)="opens = opens + 1"><p data-testid="projected">x</p></app-figures-card>`,
})
class HostComponent {
  readonly figures = signal<readonly CardFigure[]>([{ id: 'games', value: 1420, labelKey: 'games' }, { id: 'streak', value: null, labelKey: 'streak' }]);
  readonly detail = signal(true);
  readonly open = signal(false);
  readonly error = signal<string | null>(null);
  opens = 0;
}

describe('FiguresCardComponent', () => {
  it('un chiffre au format de la langue, un tiret tant qu\'il est inconnu', () => {
    const { element } = renderHost(HostComponent);
    expect(element.querySelector('[data-testid="figure-games"] dd')?.textContent?.replace(/\s/g, ' ')).toBe('1 420');
    expect(element.querySelector('[data-testid="figure-streak"] dd')?.textContent).toBe('-');
  });

  it.each([[1, 'gamesOne'], [0, 'gamesOne'], [2, 'games']])('%i : le libellé s\'accorde (en français, zéro est au singulier)', (value, label) => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.figures.set([{ id: 'games', value, labelKey: 'games' }]);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="figure-games"] dt')?.textContent).toBe(label);
  });

  it('« Détail » demande la feuille, et dit si elle est ouverte ; sans rien de plus à voir, pas de bouton', () => {
    const { host, fixture, element, click } = renderHost(HostComponent);
    click('open-detail');
    expect(host.opens).toBe(1);
    host.open.set(true);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="open-detail"]')?.getAttribute('aria-pressed')).toBe('true');
    host.detail.set(false);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="open-detail"]')).toBeNull();
  });

  it('un échec prend la place des chiffres', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.error.set('ko');
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="figures-error"]')?.textContent).toBe('ko');
    expect(element.querySelector('dl')).toBeNull();
  });

  it('sans chiffre, ce qui est projeté prend leur place', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.figures.set([]);
    fixture.detectChanges();
    expect(element.querySelector('dl')).toBeNull();
    expect(element.querySelector('[data-testid="projected"]')).not.toBeNull();
  });
});

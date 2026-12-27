import { Component, signal } from '@angular/core';
import { renderHost } from '../testing/host';
import { CardFigure, FiguresCardComponent } from './figures-card.component';

@Component({
  imports: [FiguresCardComponent],
  template: `<app-figures-card titleKey="t" [figures]="figures()" [detail]="detail()" [open]="open()" [errorKey]="error()" (opened)="opens = opens + 1" />`,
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

  it('un seul : le libellé passe au singulier', () => {
    const { host, fixture, element } = renderHost(HostComponent);
    host.figures.set([{ id: 'games', value: 1, labelKey: 'games' }]);
    fixture.detectChanges();
    expect(element.querySelector('[data-testid="figure-games"] dt')?.textContent).toBe('gamesOne');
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
});

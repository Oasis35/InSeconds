import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { registeredPlayer } from '../../../data-access/testing/fake-admin-players-api';
import { RegisteredPlayer } from '../../../domain/registered-player';
import { PlayerCardComponent } from './player-card.component';

@Component({
  imports: [PlayerCardComponent],
  template: `<ul><li appPlayerCard [player]="player()" [expanded]="expanded()"
    (toggled)="toggles = toggles + 1"><p data-testid="projected">historique</p></li></ul>`,
})
class HostComponent {
  readonly player = signal<RegisteredPlayer>(registeredPlayer({ id: 'a', pseudo: 'Alice', currentStreak: 4, streakFreezes: 1 }));
  readonly expanded = signal(false);
  toggles = 0;
}

describe('PlayerCardComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const card = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="registered-player"]') as HTMLElement;
    return { fixture, card, host: fixture.componentInstance };
  }

  it('affiche le pseudo, la série et les gels, et projette l\'historique', () => {
    const { card } = render();
    expect(card.textContent).toContain('Alice');
    expect(card.textContent).toContain('4');
    expect(card.textContent).toContain('1');
    expect(card.querySelector('[data-testid="projected"]')).not.toBeNull();
  });

  it('émet le dépliage au clic sur le pseudo', () => {
    const { card, host, fixture } = render();
    (card.querySelector('button') as HTMLButtonElement).click();
    expect(host.toggles).toBe(1);
    host.expanded.set(true);
    fixture.detectChanges();
    expect(card.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
  });

  it('montre les droits en pastilles neutres, seulement carte fermée', () => {
    const { card, host, fixture } = render();
    expect(card.querySelector('[data-testid="permission-chip"]')).toBeNull();

    host.player.set(registeredPlayer({ id: 'a', pseudo: 'Alice', permissions: ['players.tester'] }));
    fixture.detectChanges();
    expect(card.querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);

    host.expanded.set(true);
    fixture.detectChanges();
    expect(card.querySelector('[data-testid="permission-chip"]')).toBeNull();
  });

  it('n\'a plus d\'interrupteur : ils sont dans la zone dépliée', () => {
    const { card } = render();
    expect(card.querySelector('[role="switch"]')).toBeNull();
  });
});

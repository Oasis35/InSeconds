import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { registeredPlayer } from '../../../data-access/testing/fake-admin-players-api';
import { RegisteredPlayer } from '../../../domain/registered-player';
import { PlayerCardComponent } from './player-card.component';

@Component({
  imports: [PlayerCardComponent],
  template: `<ul><li appPlayerCard [player]="player()" [open]="open()" (opened)="opens = opens + 1"></li></ul>`,
})
class HostComponent {
  readonly player = signal<RegisteredPlayer>(registeredPlayer({ id: 'a', pseudo: 'Alice', currentStreak: 4, streakFreezes: 1 }));
  readonly open = signal(false);
  opens = 0;
}

describe('PlayerCardComponent', () => {
  function render() {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const card = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="registered-player"]') as HTMLElement;
    return { fixture, card, host: fixture.componentInstance };
  }

  it('affiche le pseudo, la série et les gels', () => {
    const { card } = render();
    expect(card.textContent).toContain('Alice');
    expect(card.textContent).toContain('4');
    expect(card.textContent).toContain('1');
  });

  it("résume l'inscription, les parties et la dernière visite, jamais l'email", () => {
    const { card } = render();
    const summary = card.querySelector('[data-testid="player-summary"]')?.textContent ?? '';
    expect(summary).toContain('admin.players.createdOn');
    expect(summary).toContain('admin.players.gamesCount');
    expect(summary).toContain('admin.players.seenOn');
    expect(card.textContent).not.toContain('example.com');
  });

  it("émet l'ouverture au clic sur le pseudo comme sur la carte, une fois chacun", () => {
    const { card, host } = render();
    (card.querySelector('[data-testid="open-player"]') as HTMLButtonElement).click();
    expect(host.opens).toBe(1);
    card.click();
    expect(host.opens).toBe(2);
  });

  it('la carte dont la feuille est ouverte a un fond, le bouton le dit', () => {
    const { card, host, fixture } = render();
    expect(card.querySelector('button')?.getAttribute('aria-pressed')).toBe('false');
    host.open.set(true);
    fixture.detectChanges();
    expect(card.querySelector('button')?.getAttribute('aria-pressed')).toBe('true');
    expect(card.style.background).toContain('var(--bg-inactive)');
  });

  it('montre les droits en pastilles neutres', () => {
    const { card, host, fixture } = render();
    expect(card.querySelector('[data-testid="permission-chip"]')).toBeNull();

    host.player.set(registeredPlayer({ id: 'a', pseudo: 'Alice', permissions: ['players.tester'] }));
    fixture.detectChanges();
    expect(card.querySelectorAll('[data-testid="permission-chip"]')).toHaveLength(1);
  });

  it("n'a pas d'interrupteur : ils sont dans la feuille", () => {
    const { card } = render();
    expect(card.querySelector('[role="switch"]')).toBeNull();
  });
});

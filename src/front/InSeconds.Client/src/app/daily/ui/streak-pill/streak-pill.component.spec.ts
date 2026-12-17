import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { EMPTY_STREAK, Streak } from '../../domain/streak';
import { StreakPillComponent } from './streak-pill.component';

const STREAK: Streak = { ...EMPTY_STREAK, streak: 12, freezes: 2, maxFreezes: 2, freezeEveryDays: 7 };

@Component({
  imports: [StreakPillComponent],
  template: `<app-streak-pill [streak]="streak" [linked]="true" [compact]="true" />`,
})
class StackedHost {
  streak: Streak = STREAK;
}

const separator = (root: HTMLElement) => Array.from(root.querySelectorAll('span[aria-hidden="true"]')).find(e => e.textContent === '·');

describe('StreakPillComponent', () => {
  @Component({
    imports: [StreakPillComponent],
    template: `<app-streak-pill [streak]="streak" [linked]="linked" (open)="opened = opened + 1" />`,
  })
  class Host {
    streak: Streak | null = STREAK;
    linked = true;
    opened = 0;
  }

  function render(setup: (host: Host) => void = () => {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(Host);
    setup(fixture.componentInstance);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="streak-pill"]')!;
    return { fixture, button, text: () => button.textContent!.replace(/\s+/g, ' ').trim() };
  }

  it('mode on : série et gels en texte, sans pastille ni lueur', () => {
    const { button, text } = render();
    expect(button.dataset['mode']).toBe('on');
    // Pluriels de la langue (12 jours, 2 gels) : sans traductions chargées, ce sont les clés qui s'affichent.
    expect(text()).toContain('daily.streakFreeze.pillDays.other');
    expect(text()).toContain('daily.streakFreeze.pillFreezes.other');
    expect(button.querySelectorAll('app-streak-icon')).toHaveLength(2);
    expect(getComputedStyle(button).boxShadow).toBe('none');
    expect(button.style.animation).toBe('');
  });

  it('un jour de jalon, la pastille reste un simple relevé : ni fond, ni pointillés', () => {
    const today = new Date().toISOString().slice(0, 10);
    const { button } = render(h => (h.streak = { ...STREAK, streak: 90, lastPlayedDate: today }));
    expect(button.style.background).toBe('');
    expect(button.style.border).toBe('');
    expect(button.querySelector('span[aria-hidden="true"].absolute')).toBeNull();
  });

  it('aucune série en cours : rien à afficher', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(Host);
    fixture.componentInstance.streak = null;
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="streak-pill"]')).toBeNull();
  });

  it('mode guest : série sans gels', () => {
    const { button } = render(h => (h.linked = false));
    expect(button.dataset['mode']).toBe('guest');
    expect(button.querySelectorAll('app-streak-icon')).toHaveLength(1);
  });

  it('mode protected : série et gels restants', () => {
    const { button } = render(h => (h.streak = { ...STREAK, status: 'protected', missedDays: 1 }));
    expect(button.dataset['mode']).toBe('protected');
    expect(button.querySelectorAll('app-streak-icon')).toHaveLength(2);
  });

  it('compact : seuls les nombres sont visibles, les mots restent pour les lecteurs d\'écran, pas de point central', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(StackedHost);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="streak-pill"]')!;
    const visible = Array.from(button.querySelectorAll('span[aria-hidden="true"]')).map(e => e.textContent);
    expect(visible).toEqual(['12', '2']);
    expect(button.querySelectorAll('span.sr-only')).toHaveLength(2);
    expect(separator(button)).toBeUndefined();
  });

  it('sans compact : mots visibles, flamme et gel séparés par un point', () => {
    const { button } = render();
    expect(button.querySelector('span.sr-only')).toBeNull();
    expect(separator(button)).toBeDefined();
  });

  it('un clic émet open', () => {
    const { fixture, button } = render();
    button.click();
    expect(fixture.componentInstance.opened).toBe(1);
  });
});

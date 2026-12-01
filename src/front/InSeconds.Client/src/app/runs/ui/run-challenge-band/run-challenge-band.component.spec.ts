import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { RunChallengeBandComponent } from './run-challenge-band.component';

describe('RunChallengeBandComponent', () => {
  function render(pending: boolean | null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), provideRouter([])] });
    const fixture = TestBed.createComponent(RunChallengeBandComponent);
    fixture.componentRef.setInput('link', '/');
    fixture.componentRef.setInput('titleKey', 'daily.challengeLeft.title');
    fixture.componentRef.setInput('doneKey', 'daily.challengeLeft.done');
    fixture.componentRef.setInput('hoursKey', 'daily.challengeLeft.hours');
    fixture.componentRef.setInput('minutesKey', 'daily.challengeLeft.minutes');
    fixture.componentRef.setInput('pending', pending);
    fixture.componentRef.setInput('left', { unit: 'hours', value: 6 });
    fixture.componentRef.setInput('clock', '06:12:40');
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('défi à jouer : la carte cyan mène au défi', () => {
    const el = render(true);
    expect(el.querySelector('[data-testid="daily-left"]')?.getAttribute('href')).toBe('/');
    expect(el.textContent).toContain('daily.challengeLeft.title');
    expect(el.querySelector('[data-testid="daily-done-band"]')).toBeNull();
  });

  it('défi à jouer : la carte est cernée de cyan (la tuile de focus de l\'écran)', () => {
    const card = render(true).querySelector<HTMLElement>('[data-testid="daily-left"]')!;
    expect(card.style.boxShadow).not.toBe('');
  });

  it('défi joué : une ligne discrète avec le compte à rebours', () => {
    const el = render(false);
    expect(el.querySelector('[data-testid="daily-left"]')).toBeNull();
    expect(el.querySelector('[data-testid="daily-done-band"]')?.textContent).toContain('06:12:40');
  });

  it('défi inconnu : rien', () => {
    expect(render(null).querySelector('[data-testid="daily-left"], [data-testid="daily-done-band"]')).toBeNull();
  });
});

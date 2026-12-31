import { Component, NO_ERRORS_SCHEMA, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ErrorReportingService } from '../../../core/errors/error-reporting.service';
import { LanguageService } from '../../../core/i18n/language.service';
import { ModalService } from '../../../ui/modal/modal.service';
import { GuestStreakNotice } from '../../data-access/guest-streak-notice';
import { HomeStore } from '../../data-access/home.store';
import { WeekReviewNotice } from '../../data-access/week-review-notice';
import { WeekReviewStore } from '../../data-access/week-review.store';
import { DailyScreen } from '../../domain/daily-screen';
import { DailyGuestTileComponent } from '../../ui/guest-tile/daily-guest-tile.component';
import { HomeAbandonedCardComponent } from '../../ui/home-abandoned-card/home-abandoned-card.component';
import { HomeChallengeCardComponent } from '../../ui/home-challenge-card/home-challenge-card.component';
import { HomeDoneCardComponent } from '../../ui/home-done-card/home-done-card.component';
import { StatusScreenComponent } from '../../ui/status-screen/status-screen.component';
import { WeekReviewCardComponent } from '../../ui/week-review-card/week-review-card.component';
import { DailyLauncher } from '../daily-shell/daily-launcher';
import { DailyResultView, DailyStartup, StreakSheetOpener } from '../daily-shell/daily-view';
import { DailyHomeCardComponent, NO_CHALLENGE_REFRESH_MS } from './home-card.component';

@Component({ selector: 'app-home-challenge-card', template: '<button data-testid="stub-start" (click)="startGame.emit()"></button>' })
class StubChallengeCard {
  readonly startGame = output<void>();
}
@Component({ selector: 'app-home-done-card', template: '<i data-testid="stub-done">{{ focus() ? "focus" : "plain" }}</i>' })
class StubDoneCard {
  readonly focus = input(true);
}
@Component({ selector: 'app-home-abandoned-card', template: '' })
class StubAbandonedCard {}
@Component({ selector: 'app-status-screen', template: '<i data-testid="stub-status">{{ titleKey() }}</i>' })
class StubStatusScreen {
  readonly titleKey = input('');
}
@Component({ selector: 'app-week-review-card', template: '' })
class StubWeekCard {}
@Component({ selector: 'app-daily-guest-tile', template: '<i data-testid="stub-guest-tile"></i>' })
class StubGuestTile {}

function setup(screen: DailyScreen, extra: Record<string, unknown> = {}, starting = false) {
  const store = {
    screen: signal(screen), today: () => null, stale: () => false, init: vi.fn(), linked: () => false, guestTile: () => null, abandoned: () => false,
    stats: () => null, toasts: () => ({ gelEarned: false, gelUsed: false }),
    peekTracksCount: () => 5, peekCompletedCount: () => 0, pillStreak: () => 0, bestScore: () => null, yesterdayMedian: () => null, recap: () => null,
    firstGame: () => true, gamesPlayed: () => 0, maxScore: () => 0, dayVerdict: () => null, countdown: () => '', canShare: () => true, freezesUsed: () => 0,
    abandonLoading: () => false, lostStreak: () => null, toastStreak: () => 0, ...extra,
  };
  const launcher = { starting: signal(starting), start: vi.fn(), prefetch: vi.fn(), unlock: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]), provideTranslateService(),
      { provide: HomeStore, useValue: store },
      { provide: DailyLauncher, useValue: launcher },
      { provide: DailyResultView, useValue: { rows: () => [], displayedTotal: () => 0, copied: () => false, failed: () => false, share: vi.fn() } },
      { provide: DailyStartup, useValue: { run: vi.fn() } },
      { provide: StreakSheetOpener, useValue: { open: vi.fn() } },
      { provide: GuestStreakNotice, useValue: { remember: vi.fn() } },
      { provide: WeekReviewNotice, useValue: { dismissedWeek: () => null, remember: vi.fn() } },
      { provide: LanguageService, useValue: { current: () => 'fr' } },
      { provide: ErrorReportingService, useValue: { lastErrorCode: () => null } },
      { provide: ModalService, useValue: { confirm: vi.fn() } },
    ],
  });
  TestBed.overrideComponent(DailyHomeCardComponent, {
    remove: {
      imports: [HomeChallengeCardComponent, HomeDoneCardComponent, HomeAbandonedCardComponent, StatusScreenComponent, WeekReviewCardComponent, DailyGuestTileComponent],
      providers: [WeekReviewStore],
    },
    add: { schemas: [NO_ERRORS_SCHEMA], imports: [StubChallengeCard, StubDoneCard, StubAbandonedCard, StubStatusScreen, StubWeekCard, StubGuestTile], providers: [{ provide: WeekReviewStore, useValue: { review: () => null, load: vi.fn() } }] },
  });
  const fixture = TestBed.createComponent(DailyHomeCardComponent);
  return { fixture, el: fixture.nativeElement as HTMLElement, store, launcher };
}

describe('DailyHomeCardComponent', () => {
  it('chargement : le texte d\'attente, sans carte', () => {
    const { fixture, el } = setup('loading');
    fixture.detectChanges();
    expect(el.textContent).toContain('daily.common.loading');
    expect(el.querySelector('[data-testid="stub-start"]')).toBeNull();
  });

  it('la manche qui s\'ouvre remet l\'attente, même sur la carte du défi', () => {
    const { fixture, el } = setup('welcome', {}, true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="stub-start"]')).toBeNull();
    expect(el.textContent).toContain('daily.common.loading');
  });

  it('défi à jouer : « Commencer » lance la manche, et la carte de la manche se télécharge en fond', () => {
    const { fixture, el, launcher } = setup('welcome');
    fixture.detectChanges();
    (el.querySelector('[data-testid="stub-start"]') as HTMLButtonElement).click();
    expect(launcher.start).toHaveBeenCalledTimes(1);
    expect(launcher.prefetch).toHaveBeenCalled();
  });

  it('défi fait : le résultat est la tuile du moment, sauf si une carte de tête est au-dessus', () => {
    const { fixture, el } = setup('done');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="stub-done"]')?.textContent).toBe('focus');
    fixture.componentRef.setInput('leading', true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="stub-done"]')?.textContent).toBe('plain');
  });

  it('erreur : l\'écran d\'erreur', () => {
    const { fixture, el } = setup('error');
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="stub-status"]')?.textContent).toBe('daily.error.title');
  });

  it("pas de défi : relit l'état du jour toutes les minutes, sans écran de chargement", () => {
    vi.useFakeTimers();
    try {
      const refresh = vi.fn();
      const { fixture } = setup('no_challenge', { refresh });
      fixture.detectChanges();
      vi.advanceTimersByTime(NO_CHALLENGE_REFRESH_MS - 1);
      expect(refresh).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(refresh).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pas de défi : la minuterie s'arrête quand l'écran change", () => {
    vi.useFakeTimers();
    try {
      const refresh = vi.fn();
      const { fixture, store } = setup('no_challenge', { refresh });
      fixture.detectChanges();
      (store.screen as ReturnType<typeof signal<DailyScreen>>).set('welcome');
      fixture.detectChanges();
      vi.advanceTimersByTime(NO_CHALLENGE_REFRESH_MS * 2);
      expect(refresh).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('un invité à qui la tuile est due la voit sous la carte', () => {
    const { fixture, el } = setup('welcome', { guestTile: () => 'returning' });
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="stub-guest-tile"]')).not.toBeNull();
  });
});

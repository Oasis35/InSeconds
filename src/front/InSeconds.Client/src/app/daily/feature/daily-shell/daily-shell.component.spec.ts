import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { VersionService } from '../../../core/version/version.service';
import { HomeStore } from '../../data-access/home.store';
import { DailyShare } from '../../data-access/daily-share';
import { GuestStreakNotice } from '../../data-access/guest-streak-notice';
import { LostStreakNotice } from '../../data-access/lost-streak-notice';
import { DAILY_CHALLENGE_ID } from '../provide-daily-status';
import { DailyLauncher } from './daily-launcher';
import { DailyResultView, DailyStartup, StreakSheetOpener } from './daily-view';
import { DailyShellComponent } from './daily-shell.component';

@Component({ template: 'page' })
class PageComponent {}

describe('DailyShellComponent', () => {
  const screen = signal('loading');
  const refresh = vi.fn();
  const run = vi.fn(() => Promise.resolve());
  let moment: () => string;

  function render() {
    screen.set('loading');
    refresh.mockClear();
    run.mockClear();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', component: PageComponent }]), { provide: VersionService, useValue: { allowReload: (fn: () => string) => (moment = fn) } }],
    });
    // La coque pose ses propres stores : on les remplace par des doublures pour ne tester que ce qu'elle décide.
    TestBed.overrideComponent(DailyShellComponent, {
      set: {
        providers: [
          { provide: HomeStore, useValue: { screen, refresh } },
          { provide: DailyStartup, useValue: { run } },
          { provide: DailyLauncher, useValue: { starting: signal(false) } },
          ...[DailyShare, LostStreakNotice, GuestStreakNotice, StreakSheetOpener, DailyResultView].map(token => ({ provide: token, useValue: {} })),
        ],
      },
    });
    const fixture = TestBed.createComponent(DailyShellComponent);
    fixture.detectChanges();
    return { fixture, chrome: TestBed.inject(ShellChromeStore) };
  }

  it("lance la lecture de l'état du jour au démarrage", () => {
    render();

    expect(run).toHaveBeenCalledTimes(1);
  });

  it("dit à la coque si le défi reste à jouer, est joué, ou n'est pas encore connu", () => {
    const { fixture, chrome } = render();
    expect(chrome.challengePending(DAILY_CHALLENGE_ID)).toBeNull();

    screen.set('welcome');
    fixture.detectChanges();
    expect(chrome.challengePending(DAILY_CHALLENGE_ID)).toBe(true);

    screen.set('already_played');
    fixture.detectChanges();
    expect(chrome.challengePending(DAILY_CHALLENGE_ID)).toBe(false);
  });

  it("relit l'état du jour au retour de l'onglet", () => {
    render();

    document.dispatchEvent(new Event('visibilitychange'));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('autorise le rechargement tout de suite tant que rien ne se joue, et seulement en arrière-plan à la fin du défi', () => {
    render();
    screen.set('welcome');
    expect(moment()).toBe('now');

    screen.set('done');
    expect(moment()).toBe('background');
  });
});

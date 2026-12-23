import { TestBed } from '@angular/core/testing';
import { CHALLENGE_STATUS_SOURCES } from '../../core/shell/challenge-status';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { DailyApi } from '../data-access/daily.api';
import { YesterdayEntryComponent } from './yesterday-entry/yesterday-entry.component';
import { provideDailyStatus } from './provide-daily-status';

describe('provideDailyStatus', () => {
  it('branche « Hier » en dernier sur l\'accueil, chargé à la demande', async () => {
    TestBed.configureTestingModule({ providers: [provideDailyStatus()] });
    const [entry] = TestBed.inject(HOME_MODE_ENTRIES);

    // Le bouton du live, en test, n'est pas une rubrique : il passe après.
    const { live: _live, ...rubrics } = HOME_ENTRY_ORDER;
    expect(entry.order).toBe(Math.max(...Object.values(rubrics)));
    expect(await entry.load()).toBe(YesterdayEntryComponent);
  });

  const cases: [string, boolean | null][] = [
    ['already_played', false],
    ['abandoned', false],
    ['can_start', true],
    ['resumable', true],
    ['other', null],
  ];

  it.each(cases)('l\'état %s donne %s', async (state, expected) => {
    // L'espion est rendu après chaque test par `restoreMocks` (vitest.config.mts), même quand une assertion échoue.
    vi.spyOn(DailyApi.prototype, 'today').mockResolvedValue({ state } as never);
    TestBed.configureTestingModule({ providers: [provideDailyStatus()] });
    const [source] = TestBed.inject(CHALLENGE_STATUS_SOURCES);

    expect(await source.load()).toBe(expected);
  });

  it('déclare le défi du jour à la coque : son lien est l\'accueil, le temps qui reste file jusqu\'à minuit UTC', () => {
    TestBed.configureTestingModule({ providers: [provideDailyStatus()] });
    const sources = TestBed.inject(CHALLENGE_STATUS_SOURCES);

    expect(sources.map(source => [source.id, source.link])).toEqual([['daily', '/']]);
    expect(sources[0].secondsUntilNext()).toBeGreaterThan(0);
    expect(sources[0].secondsUntilNext()).toBeLessThanOrEqual(86_400);
  });
});

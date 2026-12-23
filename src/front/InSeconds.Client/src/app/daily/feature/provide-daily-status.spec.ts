import { TestBed } from '@angular/core/testing';
import { CHALLENGE_STATUS_SOURCES } from '../../core/shell/challenge-status';
import { DailyApi } from '../data-access/daily.api';
import { provideDailyStatus } from './provide-daily-status';

describe('provideDailyStatus', () => {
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

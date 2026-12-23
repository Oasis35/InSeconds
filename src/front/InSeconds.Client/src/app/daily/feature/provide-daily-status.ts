import { EnvironmentInjector, EnvironmentProviders, createEnvironmentInjector, inject, makeEnvironmentProviders } from '@angular/core';
import { CHALLENGE_STATUS_SOURCES, ChallengeStatusSource } from '../../core/shell/challenge-status';
import { HOME_ENTRY_ORDER, HOME_MODE_ENTRIES } from '../../core/shell/home-mode-entries/home-mode-entries';
import { secondsUntilMidnightUtc } from '../../core/game-day/game-day';

/** Le nom du défi du jour dans la coque (`ShellChromeStore.challenges`). */
export const DAILY_CHALLENGE_ID = 'daily';

/**
 * Ce que le jeu du jour branche dans l'app dès le démarrage : de quoi lire si le défi est joué hors de sa page (`GET /api/daily/today`, qui ne crée
 * aucun joueur). Le client n'est jamais dans le bundle initial : il se charge à la demande, dans un injecteur à part.
 * Aussi : « Hier » au bas de l'accueil (`HOME_MODE_ENTRIES`), chargé à la demande.
 */
export function provideDailyStatus(): EnvironmentProviders {
  return makeEnvironmentProviders([
    { provide: HOME_MODE_ENTRIES, multi: true, useValue: { order: HOME_ENTRY_ORDER.yesterday, load: () => import('./yesterday-entry/yesterday-entry.component').then(m => m.YesterdayEntryComponent) } },
    {
      provide: CHALLENGE_STATUS_SOURCES,
      multi: true,
      useFactory: (): ChallengeStatusSource => {
        const parent = inject(EnvironmentInjector);
        const load = async (): Promise<boolean | null> => {
          const [{ DailyApi }, { provideDailyApi }] = await Promise.all([import('../data-access/daily.api'), import('../data-access/daily.providers')]);
          const injector = createEnvironmentInjector(provideDailyApi(), parent);
          try {
            const { state } = await injector.get(DailyApi).today();
            if (state === 'already_played' || state === 'abandoned') return false;
            return state === 'can_start' || state === 'resumable' ? true : null;
          } finally {
            injector.destroy();
          }
        };
        return {
          id: DAILY_CHALLENGE_ID,
          link: '/',
          leftKey: 'daily.challengeLeft.link',
          titleKey: 'daily.challengeLeft.title',
          doneKey: 'daily.challengeLeft.done',
          leftHoursKey: 'daily.challengeLeft.hours',
          leftMinutesKey: 'daily.challengeLeft.minutes',
          secondsUntilNext: () => secondsUntilMidnightUtc(new Date()),
          load,
        };
      },
    },
  ]);
}

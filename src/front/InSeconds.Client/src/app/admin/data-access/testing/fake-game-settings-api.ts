import { Provider } from '@angular/core';
import { GameSetting } from '../../domain/game-settings';
import { GameSettingsApi } from '../game-settings.api';

export const FAKE_GAME_SETTINGS: GameSetting[] = [
  { key: 'Daily:TracksPerChallenge', value: 5, default: 5, min: 1, max: 20 },
  { key: 'Daily:TrackCooldownPoolPercent', value: 75, default: 75, min: 10, max: 90 },
  { key: 'Daily:RetryScorePercent', value: 70, default: 70, min: 0, max: 100 },
  { key: 'Daily:StreakFreezeEveryDays', value: 7, default: 7, min: 0, max: 365 },
  { key: 'Daily:StreakFreezeMax', value: 2, default: 2, min: 0, max: 10 },
];

function defaults() {
  let current = FAKE_GAME_SETTINGS;
  return {
    list: vi.fn<() => Promise<GameSetting[]>>(() => Promise.resolve(current)),
    update: vi.fn<(key: string, value: number) => Promise<GameSetting>>((key, value) => {
      current = current.map(s => (s.key === key ? { ...s, value } : s));
      return Promise.resolve(current.find(s => s.key === key)!);
    }),
  } satisfies Record<keyof GameSettingsApi, unknown>;
}

export type FakeGameSettingsApi = ReturnType<typeof defaults>;

/** Faux `GameSettingsApi` : chaque méthode est un espion qui réussit par défaut ; `update` change la valeur relue ensuite. */
export function fakeGameSettingsApi(overrides: Partial<FakeGameSettingsApi> = {}): FakeGameSettingsApi {
  return { ...defaults(), ...overrides };
}

export function provideGameSettingsApiFake(api: FakeGameSettingsApi): Provider {
  return { provide: GameSettingsApi, useValue: api };
}

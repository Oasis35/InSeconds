import { Provider } from '@angular/core';
import { HotSetting, HotSettingValue } from '../../domain/hot-settings';
import { HotSettingsApi } from '../hot-settings.api';

const base = { isList: false, min: null, max: null } as const;
const label = (name: string) => ({ labelKey: `settings.Daily.${name}.label`, helpKey: `settings.Daily.${name}.help` });

export const FAKE_HOT_SETTINGS: HotSetting[] = [
  { ...base, key: 'Daily:TracksPerChallenge', group: 'daily', kind: 'integer', value: 5, default: 5, min: 1, max: 20, ...label('TracksPerChallenge') },
  { ...base, key: 'Daily:RetryScorePercent', group: 'daily', kind: 'integer', value: 70, default: 70, min: 0, max: 100, ...label('RetryScorePercent') },
  { ...base, key: 'Daily:HintsPerChallenge', group: 'hints', kind: 'integer', value: 2, default: 2, min: 0, max: 5, ...label('HintsPerChallenge') },
  {
    ...base, key: 'Daily:HintUnlockDurationsSeconds', group: 'hints', kind: 'duration', isList: true, value: [1, 3, 5, 10], default: [1, 3, 5, 10],
    min: 0.01, max: 99.99, ...label('HintUnlockDurationsSeconds'),
  },
  { ...base, key: 'Catalogue:Contributions:Enabled', group: 'contributions', kind: 'boolean', value: false, default: false, labelKey: 'settings.Catalogue.Contributions.Enabled.label', helpKey: 'settings.Catalogue.Contributions.Enabled.help' },
];

function defaults() {
  let current = FAKE_HOT_SETTINGS;
  return {
    list: vi.fn<() => Promise<HotSetting[]>>(() => Promise.resolve(current)),
    update: vi.fn<(key: string, value: HotSettingValue) => Promise<HotSetting>>((key, value) => {
      current = current.map(s => (s.key === key ? { ...s, value } : s));
      return Promise.resolve(current.find(s => s.key === key)!);
    }),
  } satisfies Record<keyof HotSettingsApi, unknown>;
}

export type FakeHotSettingsApi = ReturnType<typeof defaults>;

/** Faux `HotSettingsApi` : chaque méthode est un espion qui réussit par défaut ; `update` change la valeur relue ensuite. */
export function fakeHotSettingsApi(overrides: Partial<FakeHotSettingsApi> = {}): FakeHotSettingsApi {
  return { ...defaults(), ...overrides };
}

export function provideHotSettingsApiFake(api: FakeHotSettingsApi): Provider {
  return { provide: HotSettingsApi, useValue: api };
}

import { GameSetting, isValidSettingValue, settingName } from './game-settings';

const retry: GameSetting = { key: 'Daily:RetryScorePercent', value: 70, default: 70, min: 0, max: 100 };

describe('game-settings', () => {
  it('le nom court retire la section', () => {
    expect(settingName('Daily:RetryScorePercent')).toBe('RetryScorePercent');
    expect(settingName('Nu')).toBe('Nu');
  });

  it('une valeur valide est un entier dans les bornes, bornes comprises', () => {
    expect(isValidSettingValue(retry, 0)).toBe(true);
    expect(isValidSettingValue(retry, 100)).toBe(true);
    expect(isValidSettingValue(retry, 101)).toBe(false);
    expect(isValidSettingValue(retry, -1)).toBe(false);
    expect(isValidSettingValue(retry, 50.5)).toBe(false);
    expect(isValidSettingValue(retry, null)).toBe(false);
  });
});

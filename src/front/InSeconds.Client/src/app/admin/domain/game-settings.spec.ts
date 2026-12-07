import { GameSetting, groupSettings, isValidSettingValue, settingName } from './game-settings';

const retry: GameSetting = { key: 'Daily:RetryScorePercent', value: 70, default: 70, min: 0, max: 100 };

describe('game-settings', () => {
  it('le nom court retire la section', () => {
    expect(settingName('Daily:RetryScorePercent')).toBe('RetryScorePercent');
    expect(settingName('Nu')).toBe('Nu');
  });

  it('les réglages se rangent en blocs, les seuils d\'indice à part, sans bloc vide', () => {
    const make = (name: string): GameSetting => ({ key: `Daily:${name}`, value: 1, default: 1, min: 0, max: 9 });
    const groups = groupSettings([make('HintLevel2Seconds'), make('RetryScorePercent'), make('HintsPerChallenge'), make('HintLevel1Seconds')]);

    expect(groups.map(g => g.id)).toEqual(['score', 'hints']);
    expect(groups[1].settings.map(s => s.key)).toEqual(['Daily:HintsPerChallenge']);
    expect(groups[1].thresholds.map(s => s.key)).toEqual(['Daily:HintLevel1Seconds', 'Daily:HintLevel2Seconds']);
  });

  it('un réglage inconnu tombe dans un dernier bloc « other »', () => {
    const groups = groupSettings([{ key: 'Daily:Nouveau', value: 1, default: 1, min: 0, max: 9 }]);

    expect(groups.map(g => g.id)).toEqual(['other']);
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

/** Un réglage du jeu que l'admin peut modifier (liste fermée côté API) : la clé complète, ce qui s'applique, le défaut et les bornes. */
export interface GameSetting {
  readonly key: string;
  readonly value: number;
  readonly default: number;
  readonly min: number;
  readonly max: number;
}

/** Le nom court d'un réglage (`Daily:RetryScorePercent` donne `RetryScorePercent`) : la clé de la route et des libellés. */
export function settingName(key: string): string {
  return key.slice(key.indexOf(':') + 1);
}

/** Une valeur que l'API accepterait : un entier dans les bornes du réglage. */
export function isValidSettingValue(setting: GameSetting, value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= setting.min && value <= setting.max;
}

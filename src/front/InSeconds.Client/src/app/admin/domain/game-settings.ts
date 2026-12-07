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

/** Un bloc de la carte : ses réglages « simples » (une ligne chacun) puis ses seuils d'indice (une rangée de petits champs). */
export interface GameSettingGroup {
  readonly id: string;
  readonly settings: readonly GameSetting[];
  readonly thresholds: readonly GameSetting[];
}

const GROUP_NAMES: readonly { readonly id: string; readonly names: readonly string[] }[] = [
  { id: 'challenge', names: ['TracksPerChallenge', 'TrackCooldownPoolPercent'] },
  { id: 'score', names: ['RetryScorePercent', 'StreakFreezeEveryDays', 'StreakFreezeMax'] },
  { id: 'hints', names: ['HintsPerChallenge', 'HintLevel1Seconds', 'HintLevel2Seconds', 'HintLevel3Seconds', 'HintLevel4Seconds'] },
];

const isThreshold = (setting: GameSetting) => /^HintLevel\d+Seconds$/.test(settingName(setting.key));

/**
 * Range les réglages en blocs, dans l'ordre de `GROUP_NAMES` ; un réglage que la liste ne connaît pas va dans un dernier bloc « other »
 * (la liste est fermée côté API : il ne se perd jamais). Un bloc sans réglage n'existe pas.
 */
export function groupSettings(settings: readonly GameSetting[]): GameSettingGroup[] {
  const placed = new Set<string>();
  const groups = GROUP_NAMES.map(({ id, names }) => {
    const members = names.map(name => settings.find(s => settingName(s.key) === name)).filter((s): s is GameSetting => s !== undefined);
    members.forEach(s => placed.add(s.key));
    return { id, settings: members.filter(s => !isThreshold(s)), thresholds: members.filter(isThreshold) };
  });
  const others = settings.filter(s => !placed.has(s.key));
  if (others.length > 0) groups.push({ id: 'other', settings: others, thresholds: [] });
  return groups.filter(g => g.settings.length + g.thresholds.length > 0);
}

/** Une valeur que l'API accepterait : un entier dans les bornes du réglage. */
export function isValidSettingValue(setting: GameSetting, value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= setting.min && value <= setting.max;
}

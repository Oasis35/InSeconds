/** Le genre d'un réglage, tel que l'API le décrit : un entier, un nombre décimal, un booléen, ou une durée (en secondes, décimales permises). */
export type HotSettingKind = 'integer' | 'decimal' | 'boolean' | 'duration';

/** Ce qu'un réglage vaut : un nombre, un booléen, ou une liste de nombres (les « pastilles »). */
export type HotSettingValue = number | boolean | readonly number[];

/**
 * Un réglage que l'admin peut modifier à chaud, tel que l'API l'annonce : sa clé complète (`Daily:RetryScorePercent`), sa rubrique, son genre,
 * ce qui s'applique, le défaut, les bornes de chaque nombre (`null` : aucune) et les clés de texte du libellé et de l'aide.
 */
export interface HotSetting {
  readonly key: string;
  readonly group: string;
  readonly kind: HotSettingKind;
  readonly isList: boolean;
  readonly value: HotSettingValue;
  readonly default: HotSettingValue;
  readonly min: number | null;
  readonly max: number | null;
  readonly labelKey: string;
  readonly helpKey: string;
}

/** Ce que l'admin a tapé : le texte d'un champ, l'état d'un interrupteur, ou un texte par élément d'une liste. */
export type SettingDraft = string | boolean | readonly string[];

/** Une rubrique de l'écran : ses réglages, dans l'ordre où l'API les annonce. */
export interface HotSettingGroup {
  readonly id: string;
  readonly settings: readonly HotSetting[];
}

/** Range les réglages par rubrique, dans l'ordre où chaque rubrique apparaît pour la première fois. */
export function groupHotSettings(settings: readonly HotSetting[]): HotSettingGroup[] {
  const groups = new Map<string, HotSetting[]>();
  for (const setting of settings) {
    const members = groups.get(setting.group);
    if (members) members.push(setting);
    else groups.set(setting.group, [setting]);
  }
  return [...groups].map(([id, members]) => ({ id, settings: members }));
}

/**
 * Les domaines de l'écran : un onglet chacun, avec les rubriques qu'il range, dans l'ordre où elles s'affichent. Une rubrique que personne ne
 * range ici (un module neuf) tombe dans le domaine « other », affiché en dernier.
 */
export const SETTING_DOMAINS: readonly { readonly id: string; readonly groups: readonly string[] }[] = [
  { id: 'deezer', groups: ['deezer', 'refresh', 'waveform'] },
  { id: 'catalogue', groups: ['contributions', 'votes', 'suggestions', 'suggestionIndex', 'clips', 'substitution'] },
  { id: 'game', groups: ['daily', 'hints', 'streaks'] },
  { id: 'social', groups: ['social'] },
  { id: 'playlists', groups: ['playlists'] },
  { id: 'live', groups: ['live'] },
];

/**
 * Les réglages dont le changement a un effet qui ne se défait pas, ou qui ne vaut qu'à partir du prochain défi : la confirmation le dit en plus.
 * Clé du réglage (chemin complet) vers la clé de traduction de l'avertissement.
 */
export const SETTING_WARNINGS: Readonly<Record<string, string>> = {
  'Playlists:PurgeAfterDays': 'admin.settings.warning.purge',
  'Daily:RetryScorePercent': 'admin.settings.warning.nextChallenge',
  'Daily:HintsPerChallenge': 'admin.settings.warning.nextChallenge',
  'Daily:HintUnlockDurationsSeconds': 'admin.settings.warning.nextChallenge',
  'Catalogue:Youtube:Enabled': 'admin.settings.warning.youtube',
  'Catalogue:SuggestionIndex:Enabled': 'admin.settings.warning.suggestionIndex',
};

/** La clé de traduction de l'avertissement à ajouter à la confirmation d'un réglage, ou `null`. */
export function warningKeyOf(settingKey: string): string | null {
  return SETTING_WARNINGS[settingKey] ?? null;
}

/** Un domaine de l'écran : ses rubriques non vides. */
export interface HotSettingDomain {
  readonly id: string;
  readonly groups: readonly HotSettingGroup[];
}

/** Range les rubriques par domaine (ordre de `SETTING_DOMAINS`, rubriques dans l'ordre déclaré) ; un domaine sans réglage n'existe pas. */
export function groupByDomain(groups: readonly HotSettingGroup[]): HotSettingDomain[] {
  const known = new Set(SETTING_DOMAINS.flatMap(d => d.groups));
  const domains = SETTING_DOMAINS.map(domain => ({
    id: domain.id,
    groups: domain.groups.map(id => groups.find(g => g.id === id)).filter((g): g is HotSettingGroup => g !== undefined),
  }));
  domains.push({ id: 'other', groups: groups.filter(g => !known.has(g.id)) });
  return domains.filter(d => d.groups.length > 0);
}

/** Le brouillon qui montre la valeur en vigueur (avant toute frappe). */
export function draftOf(value: HotSettingValue): SettingDraft {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return String(value);
  return value.map(String);
}

/** Un nombre tapé : la virgule française est lue comme un point ; rien ou autre chose qu'un nombre fini donne `null`. */
export function parseNumber(text: string): number | null {
  const trimmed = text.trim().replace(',', '.');
  // Seulement un nombre décimal : jamais `0x10` ni `1e1`, que `Number` accepterait.
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function isValidNumber(setting: HotSetting, value: number | null): value is number {
  if (value === null) return false;
  if (setting.kind === 'integer' && !Number.isInteger(value)) return false;
  return (setting.min === null || value >= setting.min) && (setting.max === null || value <= setting.max);
}

/**
 * La valeur qu'un brouillon dit, si l'API pourrait l'accepter (genre, entier, bornes de chaque nombre, liste non vide) ; `null` sinon.
 * Le serveur recontrôle tout, y compris la cohérence entre réglages.
 */
export function parseDraft(setting: HotSetting, draft: SettingDraft): HotSettingValue | null {
  if (setting.kind === 'boolean') return typeof draft === 'boolean' ? draft : null;
  if (typeof draft === 'boolean') return null;
  if (setting.isList) {
    if (typeof draft === 'string' || draft.length === 0) return null;
    const numbers = draft.map(parseNumber);
    return numbers.every(n => isValidNumber(setting, n)) ? (numbers as number[]) : null;
  }
  if (typeof draft !== 'string') return null;
  const value = parseNumber(draft);
  return isValidNumber(setting, value) ? value : null;
}

/** Deux valeurs sont les mêmes : même nombre ou booléen, ou même liste dans le même ordre. */
export function sameValue(a: HotSettingValue, b: HotSettingValue): boolean {
  if (typeof a === 'object' && typeof b === 'object') return a.length === b.length && a.every((n, i) => n === b[i]);
  return a === b;
}

/** Le réglage ne vaut plus son défaut : le filtre « Modifiés » en parle. */
export function isModified(setting: HotSetting): boolean {
  return !sameValue(setting.value, setting.default);
}

/** Les nombres d'une valeur, pour l'écrire : `5`, ou `1, 3, 5, 10` pour une liste ; un booléen est dit par l'appelant (il se traduit). */
export function numbersText(value: number | readonly number[]): string {
  return typeof value === 'number' ? String(value) : value.join(', ');
}

/** Le texte cherché se trouve dans l'un des textes (sans tenir compte de la casse) ; une recherche vide trouve tout. */
export function matchesQuery(query: string, ...texts: readonly string[]): boolean {
  const needle = query.trim().toLowerCase();
  return needle === '' || texts.some(text => text.toLowerCase().includes(needle));
}

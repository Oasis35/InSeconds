import {
  HotSetting, SETTING_DOMAINS, draftOf, groupByDomain, groupHotSettings, isModified, matchesQuery, numbersText, parseDraft, parseNumber, sameValue, warningKeyOf,
} from './hot-settings';

const integer = (over: Partial<HotSetting> = {}): HotSetting => ({
  key: 'Daily:RetryScorePercent', group: 'daily', kind: 'integer', isList: false, value: 70, default: 70, min: 0, max: 100,
  labelKey: 'settings.Daily.RetryScorePercent.label', helpKey: 'settings.Daily.RetryScorePercent.help', ...over,
});
const list = (over: Partial<HotSetting> = {}): HotSetting => integer({
  key: 'Daily:HintUnlockDurationsSeconds', group: 'hints', kind: 'duration', isList: true, value: [1, 3, 5, 10], default: [1, 3, 5, 10], min: 0.01, max: 99.99, ...over,
});
const flag = (over: Partial<HotSetting> = {}): HotSetting => integer({ key: 'Catalogue:Contributions:Enabled', kind: 'boolean', value: false, default: false, min: null, max: null, ...over });

describe('hot-settings', () => {
  it('range les rubriques par domaine : un domaine vide n\'existe pas, une rubrique inconnue tombe dans « other »', () => {
    const groups = groupHotSettings([
      integer({ group: 'streaks' }), integer({ group: 'zzz' }), integer({ group: 'daily' }), integer({ group: 'contributions' }), integer({ group: 'hints' }),
    ]);

    const domains = groupByDomain(groups);

    expect(domains.map(d => d.id)).toEqual(['catalogue', 'game', 'other']);
    expect(domains[1].groups.map(g => g.id)).toEqual(['daily', 'hints', 'streaks']);
    expect(domains[2].groups.map(g => g.id)).toEqual(['zzz']);
  });

  it('aucune rubrique n\'est rangée deux fois, et celle de Spotify (plus aucun réglage à l\'écran) n\'existe plus', () => {
    const ranged = SETTING_DOMAINS.flatMap(d => d.groups);

    expect(new Set(ranged).size).toBe(ranged.length);
    expect(ranged).not.toContain('spotify');
  });

  it('les réglages qui ne se défont pas ou qui ne valent qu\'à partir du prochain défi portent un avertissement, pas les autres', () => {
    expect(warningKeyOf('Playlists:PurgeAfterDays')).toBe('admin.settings.warning.purge');
    expect(warningKeyOf('Daily:RetryScorePercent')).toBe('admin.settings.warning.nextChallenge');
    expect(warningKeyOf('Daily:HintsPerChallenge')).toBe('admin.settings.warning.nextChallenge');
    expect(warningKeyOf('Catalogue:Youtube:Enabled')).toBe('admin.settings.warning.youtube');
    expect(warningKeyOf('Daily:TracksPerChallenge')).toBeNull();
  });

  it('range par rubrique, dans l\'ordre de première apparition', () => {
    const groups = groupHotSettings([integer(), list(), integer({ key: 'Daily:StreakFreezeMax' })]);

    expect(groups.map(g => g.id)).toEqual(['daily', 'hints']);
    expect(groups[0].settings.map(s => s.key)).toEqual(['Daily:RetryScorePercent', 'Daily:StreakFreezeMax']);
  });

  it('le brouillon de départ montre la valeur en vigueur', () => {
    expect(draftOf(5)).toBe('5');
    expect(draftOf(true)).toBe(true);
    expect(draftOf([1, 3])).toEqual(['1', '3']);
  });

  it('lit un nombre tapé : virgule française, vide et texte refusés', () => {
    expect(parseNumber(' 0,5 ')).toBe(0.5);
    expect(parseNumber('12')).toBe(12);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('1e999')).toBeNull();
    expect(parseNumber('0x10')).toBeNull();
    expect(parseNumber('1e1')).toBeNull();
    expect(parseNumber('-3')).toBe(-3);
  });

  it('un entier doit être entier et dans les bornes', () => {
    const setting = integer();

    expect(parseDraft(setting, '40')).toBe(40);
    expect(parseDraft(setting, '0')).toBe(0);
    expect(parseDraft(setting, '100')).toBe(100);
    expect(parseDraft(setting, '101')).toBeNull();
    expect(parseDraft(setting, '-1')).toBeNull();
    expect(parseDraft(setting, '4,5')).toBeNull();
    expect(parseDraft(setting, '')).toBeNull();
  });

  it('une durée accepte les décimales dans ses bornes', () => {
    const setting = list({ isList: false, value: 1.5, default: 1.5 });

    expect(parseDraft(setting, '0,5')).toBe(0.5);
    expect(parseDraft(setting, '0,001')).toBeNull();
    expect(parseDraft(setting, '100')).toBeNull();
  });

  it('une liste est valide si chaque élément l\'est, et jamais vide', () => {
    const setting = list();

    expect(parseDraft(setting, ['1', '3', '5', '15'])).toEqual([1, 3, 5, 15]);
    expect(parseDraft(setting, ['1', '3', 'x', '15'])).toBeNull();
    expect(parseDraft(setting, ['1', '3', '5', '100'])).toBeNull();
    expect(parseDraft(setting, [])).toBeNull();
  });

  it('un booléen ne se lit que d\'un interrupteur', () => {
    expect(parseDraft(flag(), true)).toBe(true);
    expect(parseDraft(flag(), 'true')).toBeNull();
    expect(parseDraft(integer(), true)).toBeNull();
  });

  it('compare nombres, booléens et listes', () => {
    expect(sameValue(5, 5)).toBe(true);
    expect(sameValue(5, 6)).toBe(false);
    expect(sameValue(true, false)).toBe(false);
    expect(sameValue([1, 2], [1, 2])).toBe(true);
    expect(sameValue([1, 2], [2, 1])).toBe(false);
    expect(sameValue([1, 2], [1, 2, 3])).toBe(false);
  });

  it('« modifié » : la valeur n\'est plus le défaut', () => {
    expect(isModified(integer())).toBe(false);
    expect(isModified(integer({ value: 40 }))).toBe(true);
    expect(isModified(list({ value: [1, 3, 5, 15] }))).toBe(true);
  });

  it('écrit les nombres d\'une valeur', () => {
    expect(numbersText(5)).toBe('5');
    expect(numbersText([1, 3, 5, 10])).toBe('1, 3, 5, 10');
  });

  it('la recherche ignore la casse et une recherche vide trouve tout', () => {
    expect(matchesQuery('', 'Morceaux')).toBe(true);
    expect(matchesQuery('  ', 'Morceaux')).toBe(true);
    expect(matchesQuery('MORC', 'Morceaux par défi', 'Daily:TracksPerChallenge')).toBe(true);
    expect(matchesQuery('perchallenge', 'Morceaux par défi', 'Daily:TracksPerChallenge')).toBe(true);
    expect(matchesQuery('zzz', 'Morceaux par défi', 'Daily:TracksPerChallenge')).toBe(false);
  });
});

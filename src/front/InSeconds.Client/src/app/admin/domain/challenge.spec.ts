import {
  ChallengePlayer, ChallengeStats, accountPlayerCount, completeMonths, guestPlayerCount, mergeChallenges, availableMonths, chipColors, formatMonth, inMonth, monthOf, playerLabel,
  rateColor, resolveMonth, shortId, statusDotColor, statusLabelKey, neighbourMonth, monthsByYear,
} from './challenge';

const player = (overrides: Partial<ChallengePlayer> = {}): ChallengePlayer =>
  ({ playerId: '0123456789abcdef-0000', status: 'Completed', score: 100, pseudo: null, ...overrides });

describe('challenge (domaine)', () => {
  it('lit le mois d\'un jour et le met en forme', () => {
    expect(monthOf('2026-10-05')).toBe('2026-10');
    expect(formatMonth('2026-10', 'fr')).toBe('Octobre 2026');
    expect(formatMonth('2026-01', 'fr')).toBe('Janvier 2026');
    expect(formatMonth('2026-10', 'en')).toBe('October 2026');
  });

  it('liste les mois des défis, du plus récent au plus ancien, sans doublon', () => {
    const months = availableMonths(
      [{ date: '2026-09-30' }, { date: '2026-10-01' }],
      [{ date: '2026-10-05' }, { date: '2026-08-12' }],
    );

    expect(months).toEqual(['2026-10', '2026-09', '2026-08']);
  });

  describe('resolveMonth', () => {
    const months = ['2026-09', '2026-08'];

    it('garde le mois demandé s\'il a des défis', () => {
      expect(resolveMonth('2026-08', months, '2026-10')).toBe('2026-08');
    });

    it('prend le mois courant à défaut de demande', () => {
      expect(resolveMonth(null, ['2026-10', '2026-09'], '2026-10')).toBe('2026-10');
    });

    it('prend le plus récent quand ni le demandé ni le courant n\'ont de défi', () => {
      expect(resolveMonth('2026-07', months, '2026-10')).toBe('2026-09');
    });

    it('rend le mois courant sans aucun défi', () => {
      expect(resolveMonth(null, [], '2026-10')).toBe('2026-10');
    });
  });

  it('filtre les éléments d\'un mois', () => {
    const items = [{ date: '2026-10-02' }, { date: '2026-09-30' }];

    expect(inMonth(items, '2026-10')).toEqual([{ date: '2026-10-02' }]);
  });

  it('abrège un identifiant à 8 caractères et préfère le pseudo', () => {
    expect(shortId('0123456789abcdef-0000')).toBe('01234567');
    expect(playerLabel(player())).toBe('01234567');
    expect(playerLabel(player({ pseudo: 'Alice' }))).toBe('Alice');
  });

  it('le mois voisin dans la liste des mois (du plus récent au plus ancien), null au bout ou hors liste', () => {
    const months = ['2026-11', '2026-10', '2026-08'];

    expect(neighbourMonth(months, '2026-10', -1)).toBe('2026-08');
    expect(neighbourMonth(months, '2026-10', 1)).toBe('2026-11');
    expect(neighbourMonth(months, '2026-11', 1)).toBeNull();
    expect(neighbourMonth(months, '2026-08', -1)).toBeNull();
    expect(neighbourMonth(months, '2026-09', 1)).toBeNull();
  });

  it('range les mois par année, du plus ancien au plus récent, avec leur nom court', () => {
    expect(monthsByYear(['2027-01', '2026-10', '2026-09'], 'en')).toEqual([
      { year: '2026', months: [{ key: '2026-09', name: 'Sep' }, { key: '2026-10', name: 'Oct' }] },
      { year: '2027', months: [{ key: '2027-01', name: 'Jan' }] },
    ]);
    expect(monthsByYear([], 'fr')).toEqual([]);
  });

  it('compte les joueurs du défi qui ont un compte', () => {
    const challenge = { players: [player({ pseudo: 'Alice' }), player(), player({ pseudo: 'Bob' })] } as unknown as ChallengeStats;

    expect(accountPlayerCount(challenge)).toBe(2);
    expect(guestPlayerCount(challenge)).toBe(1);
  });

  it('les mois lus en entier : tous quand tous les défis sont là, sinon tous sauf le plus ancien', () => {
    const challenges = [{ date: '2026-10-05' }, { date: '2026-09-30' }] as ChallengeStats[];

    expect(completeMonths({ challenges, months: ['2026-10', '2026-09'], totalCount: 2 })).toEqual(['2026-10', '2026-09']);
    expect(completeMonths({ challenges, months: ['2026-10', '2026-09'], totalCount: 40 })).toEqual(['2026-10']);
  });

  it('fusionne des défis : le nouveau remplace celui de même identifiant, du plus récent au plus ancien', () => {
    const october = { id: 2, date: '2026-10-05', playerCount: 1 } as ChallengeStats;
    const merged = mergeChallenges(
      [october, { id: 1, date: '2026-09-30' } as ChallengeStats],
      [{ id: 0, date: '2026-08-01' } as ChallengeStats, { ...october, playerCount: 9 }],
    );

    expect(merged.map(c => [c.id, c.playerCount])).toEqual([[2, 9], [1, undefined], [0, undefined]]);
  });

  it('traduit les statuts connus seulement', () => {
    expect(statusLabelKey('Expired')).toBe('admin.players.status.Expired');
    expect(statusLabelKey('Inconnu')).toBeNull();
    expect(statusDotColor('Abandoned')).toBe('var(--color-warn)');
    expect(statusDotColor('Pending')).toBe('var(--text-faint)');
    expect(statusDotColor('Expired')).toBe('var(--text-muted)');
  });

  it('donne la même couleur au même joueur et des couleurs de la DA aux taux', () => {
    expect(chipColors('abc')).toEqual(chipColors('abc'));
    expect(chipColors('abc').bg).toMatch(/^hsl\(/);
    expect(rateColor(80)).toBe('var(--color-success)');
    expect(rateColor(40)).toBe('var(--color-warn)');
    expect(rateColor(10)).toBe('var(--color-fail)');
  });
});

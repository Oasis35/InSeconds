import {
  CONTRIBUTE_PERMISSION, RECENT_SIGNUP_DAYS, RegisteredPlayer, TESTER_PERMISSION, filterPlayers, hasPermission, isRecentSignup, maskEmail, matchesCountFilter, sortPlayers, streakBuckets, toGameStatus,
} from './registered-player';

function player(overrides: Partial<RegisteredPlayer>): RegisteredPlayer {
  return {
    id: 'a', pseudo: 'Alice', email: 'alice@example.com', createdAt: '2026-09-01T10:00:00Z', lastSeenAt: null,
    gamesPlayed: 0, isAdmin: false, permissions: [], currentStreak: 0, streakFreezes: 0, streakProtected: false, ...overrides,
  };
}

describe('registered-player', () => {
  const alice = player({});
  const bob = player({ id: 'b', pseudo: 'Bob', email: 'bob@test.fr' });
  const nobody = player({ id: 'c', pseudo: null, email: null });

  it('rend tout sans texte', () => {
    expect(filterPlayers([alice, bob], '  ')).toEqual([alice, bob]);
  });

  it('cherche dans le pseudo et l\'email sans tenir compte de la casse', () => {
    expect(filterPlayers([alice, bob], 'ALI')).toEqual([alice]);
    expect(filterPlayers([alice, bob], 'test.fr')).toEqual([bob]);
  });

  it('supporte un pseudo et un email absents', () => {
    expect(filterPlayers([nobody, alice], 'alice')).toEqual([alice]);
  });

  it('ramène un statut inconnu à « Expired »', () => {
    expect(toGameStatus('Completed')).toBe('Completed');
    expect(toGameStatus('Autre')).toBe('Expired');
  });

  it('masque l\'email en gardant la première lettre et le domaine', () => {
    expect(maskEmail('clement.rageau@gmail.com')).toBe('c•••@gmail.com');
    expect(maskEmail('a@b.fr')).toBe('a•••@b.fr');
    expect(maskEmail('sans-arobase')).toBe('•••');
    expect(maskEmail('@domaine.fr')).toBe('•••');
    expect(maskEmail('fin@')).toBe('•••');
  });

  it('un compte, admin compris, n\'a un droit que si la liste de ses droits le porte', () => {
    expect(hasPermission({ permissions: [] }, 'players.tester')).toBe(false);
    expect(hasPermission({ permissions: ['players.tester'] }, 'players.tester')).toBe(true);
    expect(hasPermission({ permissions: ['players.tester'] }, 'catalogue.contribute')).toBe(false);
  });
});

describe('streakBuckets', () => {
  it('range les séries en cours par longueur, sans compter les comptes sans série', () => {
    const streaks = [0, 1, 1, 2, 6, 7, 30].map(currentStreak => ({ currentStreak }));
    expect(streakBuckets(streaks)).toEqual({ oneDay: 2, short: 2, long: 2, total: 6 });
  });
});

describe('inscriptions récentes, testeurs et tri', () => {
  const NOW = Date.parse('2026-12-02T12:00:00Z');
  const daysAgo = (days: number) => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString();
  const player = (overrides: Partial<RegisteredPlayer>): RegisteredPlayer => ({
    id: 'a', pseudo: 'A', email: null, createdAt: daysAgo(30), lastSeenAt: null, gamesPlayed: 0, isAdmin: false, permissions: [],
    currentStreak: 0, streakFreezes: 0, streakProtected: false, ...overrides,
  });

  it("un compte est récent jusqu'à RECENT_SIGNUP_DAYS jours inclus, pas au-delà", () => {
    expect(isRecentSignup(player({ createdAt: daysAgo(RECENT_SIGNUP_DAYS) }), NOW)).toBe(true);
    expect(isRecentSignup(player({ createdAt: daysAgo(RECENT_SIGNUP_DAYS + 1) }), NOW)).toBe(false);
  });

  it("une date d'inscription illisible n'est pas récente", () => {
    expect(isRecentSignup(player({ createdAt: '' }), NOW)).toBe(false);
  });

  it('chaque compteur filtre sur son critère', () => {
    const tester = player({ permissions: [TESTER_PERMISSION] });
    expect(matchesCountFilter(tester, 'testers', NOW)).toBe(true);
    expect(matchesCountFilter(player({}), 'testers', NOW)).toBe(false);
    expect(matchesCountFilter(player({ permissions: [CONTRIBUTE_PERMISSION] }), 'contributors', NOW)).toBe(true);
    expect(matchesCountFilter(tester, 'contributors', NOW)).toBe(false);
    expect(matchesCountFilter(player({ createdAt: daysAgo(1) }), 'recent', NOW)).toBe(true);
    expect(matchesCountFilter(player({ currentStreak: 9 }), 'long', NOW)).toBe(true);
    expect(matchesCountFilter(player({ currentStreak: 9 }), 'short', NOW)).toBe(false);
  });

  it("le tri « vus récemment » garde l'ordre de l'API, « inscrits » met les derniers arrivés en tête", () => {
    const old = player({ id: 'old', createdAt: daysAgo(40) });
    const fresh = player({ id: 'fresh', createdAt: daysAgo(1) });
    const middle = player({ id: 'middle', createdAt: daysAgo(10) });
    const list = [old, fresh, middle];

    expect(sortPlayers(list, 'lastSeen')).toBe(list);
    expect(sortPlayers(list, 'created').map(p => p.id)).toEqual(['fresh', 'middle', 'old']);
    expect(list.map(p => p.id)).toEqual(['old', 'fresh', 'middle']);
  });
});

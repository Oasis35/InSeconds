import { GroupAlert, bellAlerts, groupByMonth, followedAlerts, hasNews, isToPlay, isUnread, parseBellSeen, parseSeen, pendingAlerts, withBaseline, withBellRead, withSeen } from './group-alert';

describe('group-alert', () => {
  const alert = (code: string, myScore: number | null = null, extra: Partial<GroupAlert> = {}): GroupAlert => ({
    code, title: 'Soirée', creatorPseudo: 'Léa', groupName: 'Les Bleus', memberCount: 5, playedCount: 2, myScore, myRank: myScore === null ? null : 1,
    groupId: 1, isMine: false, isActive: true, expiresAt: new Date('2026-12-20T00:00:00Z'), endedAt: null, playedBy: [], ...extra,
  });

  it('ne garde à jouer que les défis sans score', () => {
    expect(pendingAlerts([alert('A'), alert('B', 4200)]).map(a => a.code)).toEqual(['A']);
  });

  describe('cloche', () => {
    const sent = alert('S', 3000, { isMine: true, playedBy: ['Julie'] });

    const received = alert('P');

    const now = new Date('2026-12-18T12:00:00Z');
    const mine = alert('M', 3000, { isMine: true });

    it('liste les défis reçus à jouer, les défis envoyés qu\'un autre a joués, puis les reçus déjà joués', () => {
      expect(bellAlerts([alert('J', 4000), sent, mine, received], now).map(a => a.code)).toEqual(['P', 'S', 'J']);
    });

    it('oublie un défi envoyé terminé depuis une semaine, et un défi reçu terminé', () => {
      const ended = (code: string, date: string) => ({ ...sent, code, isActive: false, endedAt: new Date(date) });
      const over = alert('O', 1, { isActive: false, endedAt: new Date('2026-12-17T00:00:00Z') });
      const allPlayed = { ...sent, code: 'T', isActive: false, endedAt: null, expiresAt: new Date('2026-12-19T00:00:00Z') };

      expect(bellAlerts([ended('R', '2026-12-16T00:00:00Z'), ended('V', '2026-12-01T00:00:00Z'), over, allPlayed], now).map(a => a.code)).toEqual(['R', 'T']);
    });

    it('un défi à jouer jamais montré est du neuf ; un défi envoyé le redevient quand quelqu\'un de plus a joué', () => {
      expect(isUnread(sent, {})).toBe(true);
      expect(isUnread(received, {})).toBe(true);
      expect(isUnread(alert('J', 4000), {})).toBe(false);
      const read = withBellRead([sent, received]);
      expect(read).toEqual({ 'S:1': 1, 'P:1': 0 });
      expect(isUnread(sent, read)).toBe(false);
      expect(isUnread(received, read)).toBe(false);
      expect(isUnread({ ...sent, playedBy: ['Julie', 'Max'] }, read)).toBe(true);
    });

    it('lit ce que le navigateur retient, et tout ce qui est illisible donne une cloche jamais ouverte', () => {
      expect(parseBellSeen('{"S:1":2,"T:1":"x"}')).toEqual({ 'S:1': 2 });
      expect(parseBellSeen(null)).toEqual({});
      expect(parseBellSeen('pas du json')).toEqual({});
      expect(parseBellSeen('3')).toEqual({});
    });
  });

  describe('suivi', () => {
    const mine = alert('M', 3000, { isMine: true });
    const ended = alert('E', 2000, { isActive: false, endedAt: new Date('2026-12-16T00:00:00Z') });
    const toPlay = alert('P');
    const played = alert('J', 4000);

    it('le suivi couvre tout sauf ce qu\'il reste à jouer', () => {
      expect(isToPlay(toPlay)).toBe(true);
      expect(isToPlay(played)).toBe(false);
      expect(isToPlay(mine)).toBe(false);
      expect(followedAlerts([mine, ended, toPlay, played]).map(a => a.code)).toEqual(['M', 'E', 'J']);
    });

    it('un défi vu pour la première fois n\'est pas du neuf, mais un joueur de plus l\'est', () => {
      const first = withBaseline({}, [mine]);
      expect(hasNews(mine, first)).toBe(false);
      expect(hasNews({ ...mine, playedCount: 3 }, first)).toBe(true);
    });

    it('un défi qui vient de se terminer est du neuf, une fois', () => {
      const before = withBaseline({}, [{ ...mine, isActive: true }]);
      const after = { ...mine, isActive: false, endedAt: new Date('2026-12-17T00:00:00Z') };
      expect(hasNews(after, before)).toBe(true);
      expect(hasNews(after, withSeen([after]))).toBe(false);
    });

    it('le suivi oublie les défis qui ne sont plus listés et garde ce qui était déjà vu', () => {
      const seen = withBaseline({}, [mine, ended]);
      const next = withBaseline(seen, [{ ...mine, playedCount: 4 }]);
      expect(Object.keys(next)).toEqual(['M:1']);
      expect(next['M:1'].played).toBe(mine.playedCount);
    });

    it('lit ce que le navigateur retient, et tout ce qui est illisible donne un suivi vide', () => {
      expect(parseSeen(JSON.stringify(withSeen([mine])))).toEqual({ 'M:1': { played: 2, ended: false } });
      expect(parseSeen(null)).toEqual({});
      expect(parseSeen('pas du json')).toEqual({});
      expect(parseSeen('{"A:1":{"played":"x","ended":true}}')).toEqual({});
    });
  });

  describe('historique par mois', () => {
    it('regroupe par mois de fin, du plus récent au plus ancien', () => {
      const a = alert('A', 1, { isActive: false, endedAt: new Date('2026-12-02T00:00:00Z') });
      const b = alert('B', 1, { isActive: false, endedAt: new Date('2026-11-20T00:00:00Z') });
      const c = alert('C', 1, { isActive: false, endedAt: new Date('2026-12-10T00:00:00Z') });
      const months = groupByMonth([a, b, c]);

      expect(months.map(m => m.key)).toEqual(['2026-12', '2026-11']);
      expect(months[0].alerts.map(x => x.code)).toEqual(['A', 'C']);
    });

    it('un défi terminé d\'office est daté d\'aujourd\'hui, pas de son échéance à venir', () => {
      const done = alert('D', 1, { isActive: false, endedAt: null, expiresAt: new Date('2026-12-02T00:00:00Z') });

      expect(groupByMonth([done], new Date('2026-11-30T12:00:00Z'))[0].key).toBe('2026-11');
    });
  });
});

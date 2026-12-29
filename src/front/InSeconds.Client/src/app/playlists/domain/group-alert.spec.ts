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

    it('liste les défis reçus à jouer, puis les défis envoyés qu\'un autre a joués et les reçus déjà joués', () => {
      expect(bellAlerts([alert('J', 4000), sent, mine, received], now).map(a => a.code)).toEqual(['P', 'J', 'S']);
    });

    it('garde un défi terminé 30 jours, du plus récent au plus ancien ; un défi reçu jamais joué part avec sa fin', () => {
      const ended = (code: string, date: string, base = sent) => ({ ...base, code, isActive: false, endedAt: new Date(date) });
      const allPlayed = { ...sent, code: 'T', isActive: false, endedAt: null, expiresAt: new Date('2026-12-19T00:00:00Z') };

      const listed = bellAlerts([
        ended('ancien', '2026-11-18T13:00:00Z'), ended('trop', '2026-11-18T11:00:00Z'), ended('reçu', '2026-12-10T00:00:00Z', alert('x', 4000)),
        ended('raté', '2026-12-17T00:00:00Z', received), allPlayed, sent,
      ], now);

      expect(listed.map(a => a.code)).toEqual(['T', 'S', 'reçu', 'ancien']);
    });

    it('un défi à jouer pas lu est du neuf ; un défi envoyé le redevient quand quelqu\'un de plus a joué', () => {
      expect(isUnread(sent, {}, now)).toBe(true);
      expect(isUnread(received, {}, now)).toBe(true);
      expect(isUnread(alert('J', 4000), {}, now)).toBe(false);
      const read = withBellRead({}, [sent, received], [sent, received]);
      expect(read).toEqual({ 'S:1': 1, 'P:1': 0 });
      expect(isUnread(sent, read, now)).toBe(false);
      expect(isUnread(received, read, now)).toBe(false);
      expect(isUnread({ ...sent, playedBy: ['Julie', 'Max'] }, read, now)).toBe(true);
    });

    it('un défi terminé depuis une semaine se relit, mais n\'est plus du neuf', () => {
      const ended = (date: string) => ({ ...sent, isActive: false, endedAt: new Date(date) });

      expect(isUnread(ended('2026-12-12T00:00:00Z'), {}, now)).toBe(true);
      expect(isUnread(ended('2026-12-11T00:00:00Z'), {}, now)).toBe(false);
    });

    it('lire une ligne garde les autres, et oublie ce que la cloche ne liste plus', () => {
      expect(withBellRead({ 'P:1': 0, 'Z:9': 3 }, [sent], [sent, received])).toEqual({ 'P:1': 0, 'S:1': 1 });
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

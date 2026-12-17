import { PoolBand, PoolBalance, bandShape, bandText, biggestShortfall, countActiveSources, lastDeezerPass, neverReadCount, poolShortfalls } from './sources';

function band(from: number | null, to: number | null, percent: number, targetPercent: number): PoolBand {
  return { from, to, count: percent, percent, targetPercent };
}

describe('sources domain', () => {
  it('dit la forme de chaque tranche', () => {
    expect(bandShape(band(null, 2009, 0, 0))).toBe('upTo');
    expect(bandShape(band(2010, 2014, 0, 0))).toBe('range');
    expect(bandShape(band(2023, null, 0, 0))).toBe('from');
  });

  it('trouve la tranche la plus sous sa cible', () => {
    const pool: PoolBalance = {
      total: 100,
      bands: [band(null, 2009, 38, 15), band(2010, 2014, 21, 25), band(2015, 2019, 19, 30), band(2020, 2022, 8, 20), band(2023, null, 5, 10)],
    };
    expect(biggestShortfall(pool)?.from).toBe(2020);
  });

  it('juge le pool équilibré sous cinq points d\'écart, ou vide', () => {
    const near: PoolBalance = { total: 10, bands: [band(null, 2009, 12, 15), band(2023, null, 8, 10)] };
    expect(biggestShortfall(near)).toBeNull();
    expect(biggestShortfall({ total: 0, bands: [band(null, 2009, 0, 50)] })).toBeNull();
  });

  describe('poolShortfalls', () => {
    const pool: PoolBalance = {
      total: 100,
      bands: [band(null, 2009, 53, 15), band(2010, 2014, 19, 25), band(2015, 2019, 16, 30), band(2020, 2022, 4, 20), band(2023, null, 8, 10)],
    };

    it('liste les tranches à cinq points ou plus sous leur cible, la plus en retard d\'abord', () => {
      expect(poolShortfalls(pool).map(s => [s.band.from, s.gap])).toEqual([[2020, 16], [2015, 14], [2010, 6]]);
    });

    it('ne liste rien pour un pool vide ou équilibré', () => {
      expect(poolShortfalls({ total: 0, bands: [band(null, 2009, 0, 50)] })).toEqual([]);
      expect(poolShortfalls({ total: 10, bands: [band(null, 2009, 12, 15)] })).toEqual([]);
    });
  });

  it('écrit une tranche en toutes lettres', () => {
    expect(bandText(band(null, 2009, 0, 0))).toBe('≤ 2009');
    expect(bandText(band(2010, 2014, 0, 0))).toBe('2010-2014');
    expect(bandText(band(2023, null, 0, 0))).toBe('2023+');
  });

  describe('lastDeezerPass', () => {
    it('rend null quand aucune playlist n\'a été lue', () => {
      expect(lastDeezerPass([])).toBeNull();
      expect(lastDeezerPass([{ lastReadAt: null, lastAdded: null }])).toBeNull();
    });

    it('prend le jour le plus récent et additionne ce que les playlists lues ce jour-là ont déposé', () => {
      const pass = lastDeezerPass([
        { lastReadAt: new Date('2026-12-15T09:00:10Z'), lastAdded: 4 },
        { lastReadAt: new Date('2026-12-15T09:00:40Z'), lastAdded: 11 },
        { lastReadAt: new Date('2026-12-08T09:00:00Z'), lastAdded: 7 },
        { lastReadAt: null, lastAdded: null },
      ]);
      expect(pass?.added).toBe(15);
      expect(pass?.date.toISOString()).toBe('2026-12-15T09:00:40.000Z');
    });
  });

  describe('countActiveSources', () => {
    const youtube = (configured: boolean, enabled: boolean) => ({ configured, enabled, findClipsEnabled: false, searchesToday: 0, pendingCount: 0 });

    it('compte les sources ouvertes sur celles que l\'écran montre', () => {
      expect(countActiveSources({ enabled: true, youtube: youtube(true, true) }, { enabled: true })).toEqual({ active: 3, total: 3 });
      expect(countActiveSources({ enabled: false, youtube: youtube(true, true) }, { enabled: true })).toEqual({ active: 2, total: 3 });
    });

    it('compte YouTube fermé sans clé, et ignore les contributeurs dont la lecture a échoué', () => {
      expect(countActiveSources({ enabled: true, youtube: youtube(false, true) }, null)).toEqual({ active: 1, total: 2 });
    });
  });

  it('compte les playlists jamais lues', () => {
    expect(neverReadCount([{ lastReadAt: null }, { lastReadAt: new Date() }, { lastReadAt: null }])).toBe(2);
  });

});

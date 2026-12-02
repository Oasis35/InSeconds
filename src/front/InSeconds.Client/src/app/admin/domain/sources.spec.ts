import { PoolBand, PoolBalance, bandShape, biggestShortfall, isValidPerRun } from './sources';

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

  it.each([[1, true], [100, true], [0, false], [101, false], [2.5, false]])('valide %s : %s', (value, expected) => {
    expect(isValidPerRun(value)).toBe(expected);
  });
});

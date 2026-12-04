import { formatCompact } from './format-compact';

describe('formatCompact', () => {
  it('abrège les grands nombres selon la langue, sur trois chiffres significatifs', () => {
    expect(formatCompact(845_612, 'fr').replace(/\s/g, ' ')).toBe('846 k');
    expect(formatCompact(4_123_000, 'fr').replace(/\s/g, ' ')).toBe('4,12 M');
    expect(formatCompact(1_200_001, 'fr').replace(/\s/g, ' ')).toBe('1,2 M');
    expect(formatCompact(4_123_000, 'en')).toBe('4.12M');
  });

  it('laisse un petit nombre tel quel', () => {
    expect(formatCompact(0, 'fr')).toBe('0');
    expect(formatCompact(480, 'fr')).toBe('480');
  });
});

import { countryName } from './country-name.pipe';

describe('countryName', () => {
  it('écrit le pays dans la langue demandée', () => {
    expect(countryName('SE', 'fr')).toBe('Suède');
    expect(countryName('SE', 'en')).toBe('Sweden');
  });

  it('rend le code si ce n\'en est pas un', () => {
    expect(countryName('', 'fr')).toBe('');
  });
});

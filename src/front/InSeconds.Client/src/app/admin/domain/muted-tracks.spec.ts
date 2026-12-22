import { filterMuted, mutedCsv, mutedFileName } from './muted-tracks';

const TRACKS = [{ artist: 'Kavinsky', title: 'Nightcall' }, { artist: 'Céline Dion', title: "Pour que tu m'aimes encore" }];

describe('muted-tracks', () => {
  it('cherche dans « artiste titre », sans accent ni casse', () => {
    expect(filterMuted(TRACKS, 'celine DION pour')).toEqual([TRACKS[1]]);
    expect(filterMuted(TRACKS, 'NIGHT')).toEqual([TRACKS[0]]);
    expect(filterMuted(TRACKS, '  ')).toEqual(TRACKS);
    expect(filterMuted(TRACKS, 'zzz')).toEqual([]);
  });

  it('écrit un CSV à « ; », avec la marque UTF-8 et les guillemets doublés', () => {
    const csv = mutedCsv([{ artist: 'A;B', title: 'Le "tube"' }], { artist: 'Artiste', title: 'Titre' });

    expect(csv).toBe('\uFEFF"Artiste";"Titre"\r\n"A;B";"Le ""tube"""\r\n');
  });

  it.each(['=1+1', '+33', '-10', '@cmd'])('neutralise un champ qui commencerait une formule (%s)', start => {
    const csv = mutedCsv([{ artist: start, title: 'ok' }], { artist: 'Artiste', title: 'Titre' });

    expect(csv).toContain(`"'${start}";"ok"`);
  });

  it('nomme le fichier d\'après la playlist, sinon d\'après son identifiant', () => {
    expect(mutedFileName('Soirée années 2000 !', 7)).toBe('titres-muets-soiree-annees-2000.csv');
    expect(mutedFileName('  « Été » : 80/90', 7)).toBe('titres-muets-ete-80-90.csv');
    expect(mutedFileName('♥♥♥', 7)).toBe('titres-muets-7.csv');
  });
});

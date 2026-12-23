import { filterMuted, koTracks, mutedCsv, mutedFileName } from './muted-tracks';

const TRACKS = [{ artist: 'Kavinsky', title: 'Nightcall' }, { artist: 'Céline Dion', title: "Pour que tu m'aimes encore" }];

const LABELS = { artist: 'Artiste', title: 'Titre', status: 'Statut', not_found: 'Introuvable', refused: 'Version refusée' };

describe('muted-tracks', () => {
  it('cherche dans « artiste titre », sans accent ni casse', () => {
    expect(filterMuted(TRACKS, 'celine DION pour')).toEqual([TRACKS[1]]);
    expect(filterMuted(TRACKS, 'NIGHT')).toEqual([TRACKS[0]]);
    expect(filterMuted(TRACKS, '  ')).toEqual(TRACKS);
    expect(filterMuted(TRACKS, 'zzz')).toEqual([]);
  });

  it('écrit un CSV à « ; », avec la marque UTF-8 et les guillemets doublés', () => {
    const csv = mutedCsv([{ artist: 'A;B', title: 'Le "tube"', reason: 'not_found' }, { artist: 'C', title: 'D' }], LABELS);

    expect(csv).toBe('\uFEFF"Artiste";"Titre";"Statut"\r\n"A;B";"Le ""tube""";"Introuvable"\r\n"C";"D";""\r\n');
  });

  it.each(['=1+1', '+33', '-10', '@cmd'])('neutralise un champ qui commencerait une formule (%s)', start => {
    const csv = mutedCsv([{ artist: start, title: 'ok' }], LABELS);

    expect(csv).toContain(`"'${start}";"ok"`);
  });

  it('les KO sont les seuls titres cherchés sans succès, et leur fichier le dit', () => {
    const searched = { artist: 'A', title: 'B', reason: 'refused' as const };

    expect(koTracks([...TRACKS, searched])).toEqual([searched]);
    expect(mutedFileName('Rock', 7, new Date(2026, 0, 5), 'ko')).toBe('inseconds-ko-rock-2026-01-05.csv');
  });

  it('nomme le fichier d\'après la playlist, sinon d\'après son identifiant', () => {
    const day = new Date(2026, 11, 2);
    expect(mutedFileName('Soirée années 2000 !', 7, day)).toBe('inseconds-muets-soiree-annees-2000-2026-12-02.csv');
    expect(mutedFileName('  « Été » : 80/90', 7, day)).toBe('inseconds-muets-ete-80-90-2026-12-02.csv');
    expect(mutedFileName('♥♥♥', 7, day)).toBe('inseconds-muets-7-2026-12-02.csv');
  });
});

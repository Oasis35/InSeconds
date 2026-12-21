import { MyPlaylist, countIssues, filterPlaylists, normalized, relativeDays, shouldFlagSilent, staleAgo } from './my-playlists';

const at = new Date('2026-12-01T10:00:00Z');
const make = (code: string, title: string): MyPlaylist => ({ code, title, coverUrl: null, kind: 'deezer', lastActivityAt: at, announcedTracks: null, truncatedAt: null, gone: false });
const ALL = [make('A', 'Été 2019'), make('B', 'Rock des années 80'), make('C', 'Électro')];

describe('my-playlists', () => {
  it('compare sans accents ni majuscules', () => {
    expect(normalized('  ÉTÉ ')).toBe('ete');
  });

  it('cherche sans accents', () => {
    const none = { view: 'all', hideIssues: false, query: 'electro' } as const;

    expect(filterPlaylists(ALL, {}, none).map(p => p.code)).toEqual(['C']);
  });

  it('garde tout par défaut et masque celles à réparer sur demande', () => {
    const repairs = { B: 'gone' } as const;

    expect(filterPlaylists(ALL, repairs, { view: 'all', hideIssues: false, query: '' })).toHaveLength(3);
    expect(filterPlaylists(ALL, repairs, { view: 'all', hideIssues: true, query: '' }).map(p => p.code)).toEqual(['A', 'C']);
  });

  it('la vue « à réparer » ne garde que celles-ci, interrupteur sans effet', () => {
    const repairs = { B: 'down' } as const;

    expect(filterPlaylists(ALL, repairs, { view: 'issues', hideIssues: true, query: '' }).map(p => p.code)).toEqual(['B']);
    expect(countIssues(ALL, repairs)).toBe(1);
  });

  it('dit l\'ancienneté en français et en anglais', () => {
    const now = new Date('2026-12-04T10:00:00Z');

    expect(relativeDays(at, now, 'fr')).toBe('il y a 3 jours');
    expect(relativeDays(at, now, 'en')).toBe('3 days ago');
    expect(relativeDays(now, now, 'fr')).toBe('aujourd’hui');
    expect(relativeDays(new Date('2026-09-01T00:00:00Z'), now, 'fr')).toBe('il y a 3 mois');
  });
});

describe('shouldFlagSilent', () => {
  it('signale plus de cinq titres sans extrait, ou 2 % de la playlist', () => {
    expect(shouldFlagSilent(6, null)).toBe(true);
    expect(shouldFlagSilent(5, 1000)).toBe(false);
    expect(shouldFlagSilent(3, 100)).toBe(true);
    expect(shouldFlagSilent(2, 200)).toBe(false);
    expect(shouldFlagSilent(0, 10)).toBe(false);
    expect(shouldFlagSilent(4, 200)).toBe(true);
    expect(shouldFlagSilent(2, 100)).toBe(true);
    expect(shouldFlagSilent(5, null)).toBe(false);
    expect(shouldFlagSilent(null, 10)).toBe(false);
  });
});

describe('staleAgo', () => {
  const now = new Date('2026-12-21T12:00:00Z');

  it('ne dit l\'ancienneté qu\'au-delà de 30 jours', () => {
    expect(staleAgo(new Date('2026-12-10T12:00:00Z'), now, 'fr')).toBe('');
    expect(staleAgo(new Date('2026-10-10T12:00:00Z'), now, 'fr')).toContain('mois');
  });
});

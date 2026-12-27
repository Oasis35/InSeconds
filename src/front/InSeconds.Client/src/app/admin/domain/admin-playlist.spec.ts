import { adminPlaylist, adminPlaylistDetail } from '../data-access/testing/fake-admin-playlists-api';
import { NO_PLAYLIST_FILTERS, filterPlaylists, gapReasons, normalizeSearch, ownersOf, playlistListOf } from './admin-playlist';

describe('admin-playlist', () => {
  it('les raisons de l\'écart : seulement celles qui comptent un titre', () => {
    expect(gapReasons({ replaced: 129, duplicates: 21, missing: 7, overLimit: 0 })).toEqual([{ key: 'duplicates', count: 21 }]);
    expect(gapReasons({ replaced: 3, duplicates: 0, missing: 0, overLimit: 0 })).toEqual([]);
  });

  const alice = adminPlaylist({ id: 1, title: 'Années 80', creatorPseudo: 'Léa', problem: true, silent: 2 });
  const bob = adminPlaylist({ id: 2, title: 'Rock', creatorPseudo: 'Bob', kind: 'spotify', sessions: 0, stale: true });
  const hand = adminPlaylist({ id: 3, title: 'Ma sélection', creatorPseudo: 'Léa', kind: 'hand' });
  const all = [alice, bob, hand];

  it('normalise : sans accent, minuscules', () => {
    expect(normalizeSearch('  Léa ')).toBe('lea');
  });

  it('cherche dans le titre et dans le pseudo du déposant, sans accent', () => {
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, text: 'annees' }).map(p => p.id)).toEqual([1]);
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, text: 'lea' }).map(p => p.id)).toEqual([1, 3]);
  });

  it('filtre par vue, origine et déposant, en gardant l\'ordre', () => {
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, view: 'problems' }).map(p => p.id)).toEqual([1]);
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, view: 'neverPlayed' }).map(p => p.id)).toEqual([2]);
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, view: 'stale' }).map(p => p.id)).toEqual([2]);
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, origin: 'hand' }).map(p => p.id)).toEqual([3]);
    expect(filterPlaylists(all, { ...NO_PLAYLIST_FILTERS, owner: 'Léa' }).map(p => p.id)).toEqual([1, 3]);
  });

  it('liste les déposants, le plus de problèmes d\'abord, sans ceux sans pseudo', () => {
    const orphan = adminPlaylist({ id: 4, creatorPseudo: null });
    expect(ownersOf([...all, orphan])).toEqual([
      { pseudo: 'Léa', playlists: 2, problems: 1 },
      { pseudo: 'Bob', playlists: 1, problems: 0 },
    ]);
  });

  it('la liste que demande l\'adresse : inconnue, ou « ajoutés à la main » sans morceau, aucune ne s\'ouvre', () => {
    const detail = adminPlaylistDetail();
    expect(['silent', 'tracks', 'history', 'pool', 'autre', null].map(name => playlistListOf(detail, name))).toEqual(['silent', 'tracks', 'history', null, null, null]);
    const pool = [{ artist: 'A', title: 'T', state: 'playable' as const, addedAt: '2026-12-01T10:00:00Z', checkedAt: null, replacementArtist: null, replacementTitle: null, replacementKind: null }];
    expect(playlistListOf(adminPlaylistDetail({ pool }), 'pool')).toBe('pool');
  });
});

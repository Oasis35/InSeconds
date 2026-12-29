import { maskLinkCodes } from './link-path';

describe('maskLinkCodes', () => {
  it('remplace le code d\'un lien', () => {
    expect(maskLinkCodes('/ranking/join/ABCD2345')).toBe('/ranking/join/{code}');
    expect(maskLinkCodes('/p/ABCD2345')).toBe('/p/{code}');
    expect(maskLinkCodes('/share/playlist/ABCD2345')).toBe('/share/playlist/{code}');
    expect(maskLinkCodes('/playlists/new')).toBe('/playlists/new');
    expect(maskLinkCodes('https://api.inseconds.cc/api/playlists/ABCD2345/answers')).toBe('https://api.inseconds.cc/api/playlists/{code}/answers');
    expect(maskLinkCodes('/api/social/invitations/ABCD2345/join')).toBe('/api/social/invitations/{code}/join');
  });

  it("masque aussi une adresse complète et un chemin en capitales", () => {
    expect(maskLinkCodes('https://api.inseconds.cc/api/social/invitations/ABCD2345/join')).toBe('https://api.inseconds.cc/api/social/invitations/{code}/join');
    expect(maskLinkCodes('/Ranking/join/ABCD2345')).toBe('/Ranking/join/{code}');
  });

  it('laisse les autres chemins', () => {
    for (const path of ['/ranking', '/history/daily', '/daily', '/api/social/groups/3']) {
      expect(maskLinkCodes(path)).toBe(path);
    }
  });
});

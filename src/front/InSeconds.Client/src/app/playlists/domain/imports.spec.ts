import { PlaylistImport, importRatio, isPending, isQueuedLink } from './imports';

const item: PlaylistImport = { id: 'a', link: 'l', title: 't', coverUrl: null, status: 'preparing', done: 38, total: 100, ahead: 0, errorCode: null };

describe('imports', () => {
  it('reconnaît les liens Spotify, pas les autres', () => {
    expect(isQueuedLink(' https://open.spotify.com/playlist/37i9dQZF1DX8a1tdzq5tbM?si=x ')).toBe(true);
    expect(isQueuedLink('https://open.spotify.com/intl-fr/playlist/37i9dQZF1DX8a1tdzq5tbM')).toBe(true);
    expect(isQueuedLink('spotify:playlist:37i9dQZF1DX8a1tdzq5tbM')).toBe(true);
    expect(isQueuedLink('https://www.deezer.com/fr/playlist/123')).toBe(false);
    expect(isQueuedLink('123456')).toBe(false);
  });

  it.each([
    'https://music.apple.com/fr/playlist/lingtape/pl.u-KVXBBJWsmgB1L9',
    'https://geo.music.apple.com/fr/playlist/lingtape/pl.u-KVXBBJWsmgB1L9?itscg=1',
    'https://music.apple.com/fr/library/playlist/p.AWXodVXt5BXl0B',
  ])('envoie en file tout lien Apple Music : le serveur dit ce qui ne va pas (%s)', link => expect(isQueuedLink(link)).toBe(true));

  it('un site qui imite Apple Music n\'en est pas un', () => expect(isQueuedLink('https://music.apple.com.pirate.test/fr/playlist/x/pl.u-1')).toBe(false));

  it('dit la part faite, et rien tant que rien ne l\'est', () => {
    expect(importRatio(item)).toBe(0.38);
    expect(importRatio({ ...item, done: 0 })).toBeNull();
    expect(importRatio({ ...item, status: 'waiting' })).toBeNull();
  });

  it('une préparation en échec n\'est plus en cours', () => {
    expect(isPending(item)).toBe(true);
    expect(isPending({ ...item, status: 'failed' })).toBe(false);
  });
});

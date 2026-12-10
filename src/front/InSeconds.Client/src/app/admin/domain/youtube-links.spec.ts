import { VideoDetail } from './videos';
import { formatClipDuration, formatReadTime, formatViews, isStaleVideo, youtubeEmbedUrl, youtubeSearchUrl, youtubeWatchUrl } from './youtube-links';

describe('liens YouTube', () => {
  it('le lecteur intégré : youtube-nocookie, sans lecture automatique', () => {
    expect(youtubeEmbedUrl('dQw4w9WgXcQ')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=0&playsinline=1&rel=0');
    expect(youtubeEmbedUrl('a_b-C1234567')).toBeNull();
    expect(youtubeEmbedUrl('a_b-C123456')).not.toBeNull();
  });

  it.each(['', 'dQw4w9WgXc', 'dQw4w9WgXcQQ', 'dQw4w9WgX/Q', 'dQw4w9WgX?Q', '"><script>', 'https://evil.example/x', 'dQw4w9WgXc ', 'dQw4w9WgXc\n', 'dQw4w9WgXé'])(
    'refuse tout ce qui n\'est pas un identifiant de 11 caractères : %j', id => {
      expect(youtubeEmbedUrl(id)).toBeNull();
    });

  it('ouvre la vidéo sur YouTube par son identifiant', () => {
    expect(youtubeWatchUrl('dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
  });

  it('encode l\'identifiant (jamais une injection dans la requête)', () => {
    expect(youtubeWatchUrl('a&b=c')).toBe('https://www.youtube.com/watch?v=a%26b%3Dc');
  });

  it('cherche « artiste titre », espaces, accents et & encodés', () => {
    expect(youtubeSearchUrl('Mylène Farmer', 'Désenchantée')).toBe('https://www.youtube.com/results?search_query=Myl%C3%A8ne%20Farmer%20D%C3%A9senchant%C3%A9e');
    expect(youtubeSearchUrl('Simon & Garfunkel', 'The Boxer')).toBe('https://www.youtube.com/results?search_query=Simon%20%26%20Garfunkel%20The%20Boxer');
  });

  it('formate les vues en entier avec le séparateur de la langue, sans jamais abréger', () => {
    expect(formatViews(1234567, 'en')).toBe('1,234,567');
    expect(formatViews(1234567, 'fr').replace(/\s/g, ' ')).toBe('1 234 567');
    expect(formatViews(1_500_000_000, 'en')).toBe('1,500,000,000');
  });

  it('dit si la valeur est périmée d\'après le détail', () => {
    const detail: VideoDetail = {
      videoId: 'a', title: 't', channel: 'c', views: 1, durationSeconds: 60, embeddable: true, readAt: new Date('2026-12-09T14:05:00Z'), stale: true,
    };
    expect(isStaleVideo(detail)).toBe(true);
    expect(isStaleVideo({ ...detail, stale: false })).toBe(false);
  });
});

describe('formatClipDuration et formatReadTime', () => {
  it('écrit la durée en minutes et secondes, avec les heures au-delà', () => {
    expect(formatClipDuration(258)).toBe('4:18');
    expect(formatClipDuration(3725)).toBe('1:02:05');
    expect(formatClipDuration(null)).toBe('');
  });

  it('écrit l\'heure de lecture à la française', () => {
    expect(formatReadTime(new Date(2026, 11, 10, 14, 5), 'fr')).toBe('14 h 05');
  });
});

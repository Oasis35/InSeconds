import { ClipInputs, ClipContext, VideoDetail, clipPresentation } from './videos';

const video: VideoDetail = { videoId: 'abcdefghijk', title: 't', channel: 'c', views: 1, durationSeconds: 60, embeddable: true, readAt: new Date(0), stale: false };
const ready = { status: 'ready' } as const;
const context = (over: Partial<ClipContext> = {}): ClipContext => ({ configured: true, video: null, pending: false, unavailable: false, ...over });
const clip = (over: Partial<ClipInputs> = {}): ClipInputs => ({ ...ready, youtubeState: null, youtubeVideoId: null, ...over });

describe('clipPresentation', () => {
  it('ne dit rien sans YouTube branché, quel que soit le clip', () => {
    for (const state of ['found', 'ambiguous', 'missing', 'cleared', null] as const)
      expect(clipPresentation(clip({ youtubeState: state, youtubeVideoId: state === 'found' ? 'abcdefghijk' : null }), context({ configured: false, video }))).toBeNull();
  });

  it('dit trouvé quand le détail de la vidéo est lu', () => {
    expect(clipPresentation(clip({ youtubeState: 'found', youtubeVideoId: 'abcdefghijk' }), context({ video }))).toBe('found');
  });

  it('dit « en cours » tant que des détails sont attendus, puis « indisponible » si YouTube ne répond pas, sinon « disparue »', () => {
    const noted = clip({ youtubeState: 'found', youtubeVideoId: 'abcdefghijk' });
    expect(clipPresentation(noted, context({ pending: true }))).toBe('loading');
    expect(clipPresentation(noted, context({ pending: true, unavailable: true }))).toBe('loading');
    expect(clipPresentation(noted, context({ unavailable: true }))).toBe('unavailable');
    expect(clipPresentation(noted, context())).toBe('gone');
  });

  it('garde « plusieurs vidéos » et « introuvable » quel que soit le détail', () => {
    expect(clipPresentation(clip({ youtubeState: 'ambiguous', youtubeVideoId: 'abcdefghijk' }), context({ video }))).toBe('ambiguous');
    expect(clipPresentation(clip({ youtubeState: 'ambiguous' }), context({ pending: true }))).toBe('ambiguous');
    expect(clipPresentation(clip({ youtubeState: 'missing' }), context())).toBe('missing');
  });

  it('dit « aucune » sur un morceau lu sans vidéo retenue (retirée ou jamais cherchée), rien sur un morceau pas encore lu', () => {
    expect(clipPresentation(clip({ youtubeState: 'cleared' }), context())).toBe('none');
    expect(clipPresentation(clip({ youtubeState: null }), context())).toBe('none');
    expect(clipPresentation(clip({ status: 'pending', youtubeState: null }), context())).toBeNull();
    expect(clipPresentation(clip({ status: 'not_found', youtubeState: 'cleared' }), context())).toBeNull();
  });
});

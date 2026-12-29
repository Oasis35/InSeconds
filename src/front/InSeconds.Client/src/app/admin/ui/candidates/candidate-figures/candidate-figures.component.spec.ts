import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Candidate } from '../../../domain/candidates';
import { candidate, videoDetail } from '../../../data-access/testing/fake-catalogue-api';
import { CandidateFiguresComponent } from './candidate-figures.component';

describe('CandidateFiguresComponent', () => {
  function render(value: Candidate, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateFiguresComponent);
    fixture.componentRef.setInput('candidate', value);
    for (const [name, v] of Object.entries(inputs)) fixture.componentRef.setInput(name, v);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = (testid: string) => el.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
    return { el, q, fixture };
  }

  const clip = { youtubeVideoId: 'abc', youtubeState: 'found' as const };
  const text = (node: HTMLElement | null) => node!.textContent!.replace(/\s/g, ' ').trim();

  it('dit le rang et les fans Deezer, abrégés', () => {
    const { q } = render(candidate({ rank: 845_000, artistFans: 4_100_000 }));

    expect(text(q('candidate-rank'))).toBe('#845 k');
    expect(text(q('candidate-fans'))).toBe('4,1 M');
  });

  it('ne dit que ce que Deezer donne : fans seuls sans rang, rien sans rien', () => {
    const fansOnly = render(candidate({ rank: null, artistFans: 0 }));
    expect(text(fansOnly.q('candidate-fans'))).toBe('0');
    expect(fansOnly.q('candidate-rank')).toBeNull();

    TestBed.resetTestingModule();
    const rankOnly = render(candidate({ rank: 845_000, artistFans: null }));
    expect(text(rankOnly.q('candidate-data-deezer'))).not.toContain('·');
    expect(rankOnly.q('candidate-fans')).toBeNull();

    TestBed.resetTestingModule();
    const none = render(candidate({ rank: null, artistFans: null }));
    expect(none.q('candidate-data-deezer')).toBeNull();
  });

  it('dit les vues du clip, abrégées', () => {
    const { q } = render(candidate(clip), { videosConfigured: true, video: videoDetail({ views: 1_873_402_551 }) });

    expect(text(q('candidate-youtube-views'))).toBe('1,87 Md');
    expect(q('candidate-data-youtube')!.getAttribute('data-state')).toBe('found');
    expect(q('source-logo-youtube')!.getAttribute('src')).toBe('logos/youtube-icon.png');
  });

  it('pendant la lecture, une barre grise sans texte', () => {
    const { q } = render(candidate(clip), { videosConfigured: true, videosLoading: true });

    expect(text(q('candidate-youtube-loading'))).toBe('admin.candidates.dataSource.youtube');
    expect(q('candidate-youtube-loading-bar')!.className).toContain('motion-reduce:animate-none');
  });

  it('plusieurs vidéos : les vues, et l\'état dans l\'infobulle', () => {
    const { q } = render(candidate({ youtubeVideoId: 'abc', youtubeState: 'ambiguous' }), { videosConfigured: true, video: videoDetail({ views: 847_220 }) });

    expect(q('candidate-youtube-views')).not.toBeNull();
    expect(q('candidate-youtube-ambiguous')!.getAttribute('title')).toBe('admin.candidates.indicator.youtubeTitle.ambiguous');
  });

  it('introuvable, vidéo indisponible, YouTube qui ne répond pas', () => {
    expect(render(candidate({ youtubeState: 'missing' }), { videosConfigured: true }).q('candidate-youtube-missing')).not.toBeNull();

    TestBed.resetTestingModule();
    expect(render(candidate(clip), { videosConfigured: true, video: null }).q('candidate-youtube-gone')).not.toBeNull();

    TestBed.resetTestingModule();
    const down = render(candidate(clip), { videosConfigured: true, video: null, videosUnavailable: true });
    expect(down.q('candidate-youtube-unavailable')).not.toBeNull();
    expect(down.q('candidate-youtube-gone')).toBeNull();
  });

  it('rien de YouTube sans clé, sans donnée ou avec un clip retiré', () => {
    expect(render(candidate(clip), { videosConfigured: false, video: videoDetail() }).q('candidate-data-youtube')).toBeNull();

    for (const state of ['cleared', null] as const) {
      TestBed.resetTestingModule();
      const { el } = render(candidate({ youtubeVideoId: null, youtubeState: state }), { videosConfigured: true });
      expect(el.querySelector('[data-testid^="candidate-data-youtube"], [data-testid^="candidate-youtube"]')).toBeNull();
    }
  });
});

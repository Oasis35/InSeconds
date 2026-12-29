import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Candidate } from '../../../domain/candidates';
import { candidate, videoDetail } from '../../../data-access/testing/fake-catalogue-api';
import { CandidateIndicatorsComponent } from './candidate-indicators.component';

describe('CandidateIndicatorsComponent', () => {
  function render(value: Candidate, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateIndicatorsComponent);
    fixture.componentRef.setInput('candidate', value);
    for (const [name, v] of Object.entries(inputs)) fixture.componentRef.setInput(name, v);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const q = (testid: string) => el.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
    return { el, q, fixture };
  }

  it('dit le rang et les fans, les playlists suivies, les réponses derrière le taux et les proposants', () => {
    const { q } = render(candidate({
      source: 'contributor', proposedBy: 'Lucas', proposalCount: 2, inVote: true, releaseYear: 1995, playlistCount: 3, artistFoundPercent: 62,
      artistAnswerCount: 48, artistPoolTrackCount: 4, rank: 845_612, artistFans: 4_123_000,
    }));

    for (const id of ['candidate-playlists', 'candidate-found-detail', 'candidate-votes', 'candidate-proposals']) expect(q(id)).not.toBeNull();
    expect(q('candidate-rank')!.textContent!.replace(/\s/g, ' ')).toContain('846 k');
    expect(q('candidate-fans-detail')!.textContent!.replace(/\s/g, ' ')).toContain('4,12 M');
  });

  it('un candidat proposé hors vote montre ses proposants, sans vote ni barre', () => {
    const { q } = render(candidate({ source: 'contributor', proposedBy: 'Lucas', proposalCount: 3, inVote: false, rank: null, artistFans: null, releaseYear: null }));

    expect(q('candidate-detail-contributors')).not.toBeNull();
    expect(q('candidate-proposals')!.textContent).toContain('admin.candidates.indicator.proposedByFirst');
    expect(q('candidate-votes')).toBeNull();
  });

  it('sans aucun détail (une ligne dépliée pour voter seulement), rien', () => {
    const { q } = render(candidate({ rank: null, artistFans: null, playlistCount: null, artistFoundPercent: null, proposalCount: 0, inVote: false }));

    expect(q('candidate-details')).toBeNull();
  });

  it('retirer la vidéo d\'un morceau pas lu (le bloc disparaît entièrement) ne casse pas', async () => {
    const { q, fixture, el } = render(candidate({ rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' }), { video: videoDetail(), videosConfigured: true });
    document.body.append(el);
    q('candidate-youtube-remove')!.click();

    fixture.componentRef.setInput('candidate', candidate({ rank: 10, status: 'pending', youtubeVideoId: null, youtubeState: 'cleared' }));
    fixture.detectChanges();
    await fixture.whenStable();

    expect(q('candidate-youtube-panel')).toBeNull();
    el.remove();
  });

  it('aucune vidéo retenue : le bloc pour coller un lien, rien sans clé ni sur un morceau pas lu', () => {
    for (const state of ['cleared', null] as const) {
      TestBed.resetTestingModule();
      const open = render(candidate({ youtubeVideoId: null, youtubeState: state }), { videosConfigured: true });
      expect(open.q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('none');
      expect(open.q('candidate-youtube-change')).not.toBeNull();
      expect(open.q('candidate-youtube-remove')).toBeNull();
    }

    TestBed.resetTestingModule();
    const off = render(candidate({ youtubeVideoId: null, youtubeState: 'cleared', rank: 5 }), { videosConfigured: false });
    expect(off.q('candidate-youtube-panel')).toBeNull();

    TestBed.resetTestingModule();
    const pending = render(candidate({ status: 'pending', youtubeVideoId: null, youtubeState: null }), { videosConfigured: true });
    expect(pending.q('candidate-youtube-panel')).toBeNull();
  });

  it('le panneau déplié porte le bloc YouTube en dernier, et relaie ses actions', () => {
    const { q, el, fixture } = render(candidate({ rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' }), { video: videoDetail(), videosConfigured: true });
    const watched: number[] = [];
    const removed: number[] = [];
    fixture.componentInstance.watchVideo.subscribe(() => watched.push(1));
    fixture.componentInstance.videoRemoveRequested.subscribe(() => removed.push(1));

    const blocks = Array.from(el.querySelectorAll('[data-testid="candidate-details"] > div')).map(b => b.getAttribute('data-testid') ?? 'youtube');
    expect(blocks[blocks.length - 1]).toBe('candidate-youtube-card');
    q('candidate-youtube-watch')!.click();
    q('candidate-youtube-remove')!.click();

    expect(watched).toEqual([1]);
    expect(removed).toEqual([1]);
  });

  it('sans YouTube branché, le panneau n\'a pas de bloc YouTube', () => {
    const { q } = render(candidate({ rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' }), { video: videoDetail(), videosConfigured: false });

    expect(q('candidate-youtube-panel')).toBeNull();
  });


  it('déplié, la tuile MusicBrainz dit reprise, live, première sortie et pays, et mène à la fiche', () => {
    const recording = { recordingId: 'abc', year: 2001, country: 'US', isCover: true, isLive: true };
    const { q } = render(candidate({ musicBrainz: recording }));

    expect(q('candidate-recording-cover')).not.toBeNull();
    expect(q('candidate-recording-live')).not.toBeNull();
    expect(q('candidate-recording-year')!.textContent).toContain('2001');
    expect(q('candidate-recording-country')!.textContent).toContain('États-Unis');
    const link = q('candidate-recording-open') as HTMLAnchorElement;
    expect(link.href).toBe('https://musicbrainz.org/recording/abc');
    expect(link.rel).toBe('noopener noreferrer');
  });

  it('pas de tuile MusicBrainz sans fiche ; ce qui est inconnu n\'est pas écrit', () => {
    expect(render(candidate()).q('candidate-musicbrainz-detail')).toBeNull();

    TestBed.resetTestingModule();
    const recording = { recordingId: 'abc', year: null, country: null, isCover: false, isLive: false };
    TestBed.resetTestingModule();
    const open = render(candidate({ musicBrainz: recording }));
    expect(open.q('candidate-recording-open')).not.toBeNull();
    for (const id of ['candidate-recording-cover', 'candidate-recording-live', 'candidate-recording-year', 'candidate-recording-country']) expect(open.q(id)).toBeNull();
  });
});

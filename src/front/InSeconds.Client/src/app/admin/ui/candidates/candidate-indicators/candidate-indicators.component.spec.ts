import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Candidate } from '../../../domain/candidates';
import { candidate, videoDetail } from '../../../data-access/testing/fake-catalogue-api';
import { CandidateIndicatorsComponent } from './candidate-indicators.component';

describe('CandidateIndicatorsComponent', () => {
  function render(value: Candidate, open = false, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateIndicatorsComponent);
    fixture.componentRef.setInput('candidate', value);
    fixture.componentRef.setInput('open', open);
    for (const [name, v] of Object.entries(inputs)) fixture.componentRef.setInput(name, v);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toggled: number[] = [];
    fixture.componentInstance.toggled.subscribe(() => toggled.push(1));
    const q = (testid: string) => el.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
    const lines = () => Array.from(el.querySelectorAll('[data-testid^="candidate-data-"]')).map(l => l.getAttribute('data-testid'));
    return { el, q, lines, toggled, fixture };
  }

  it('la ligne ne montre pas « nos joueurs » : seule sa gélule Deezer (rang, fans) a sa place', () => {
    const { q, lines } = render(candidate({ inVote: true, voteResultReady: true, votes: { yes: 5, no: 2, unknown: 1 }, artistFoundPercent: 62, rank: 845_000, artistFans: 4_100_000 }));

    expect(lines()).toEqual(['candidate-data-deezer', 'candidate-data-deezer-row']);
    for (const id of ['candidate-vote-summary', 'candidate-found', 'candidate-rank-chip']) expect(q(id)).toBeNull();
    expect(q('candidate-rank')!.textContent!.replace(/\s/g, ' ')).toContain('#845 k');
    expect(q('candidate-fans')!.textContent!.replace(/\s/g, ' ')).toContain('4,1 M');
  });

  it('la gélule Deezer ne dit que ce que Deezer donne : fans seuls sans rang, aucune gélule sans rien', () => {
    const fansOnly = render(candidate({ rank: null, artistFans: 985_000 }));
    expect(fansOnly.q('candidate-data-deezer')).not.toBeNull();
    expect(fansOnly.q('candidate-rank')).toBeNull();
    expect(fansOnly.q('candidate-fans')).not.toBeNull();

    TestBed.resetTestingModule();
    const rankOnly = render(candidate({ rank: 845_000, artistFans: null, youtubeState: null, youtubeVideoId: null }), false, { videosConfigured: false });
    expect(rankOnly.q('candidate-data-deezer-row')!.textContent).not.toContain('·');
    expect(rankOnly.q('candidate-fans-row')).toBeNull();
    expect(rankOnly.q('candidate-pills-row')).not.toBeNull();

    TestBed.resetTestingModule();
    const zeroFans = render(candidate({ rank: null, artistFans: 0 }));
    expect(zeroFans.q('candidate-fans')!.textContent!.trim()).toBe('0');

    TestBed.resetTestingModule();
    const none = render(candidate({ rank: null, artistFans: null }));
    expect(none.lines()).toEqual([]);
  });

  it('déplié, les pastilles Deezer et YouTube disparaissent : leurs cartes du détail les remplacent', () => {
    const { q } = render(candidate({ rank: 845_612, artistFans: 4_123_000, youtubeVideoId: 'abc', youtubeState: 'found' }), true, { video: videoDetail(), videosConfigured: true });

    expect(q('candidate-data-youtube')).toBeNull();
    expect(q('candidate-data-youtube-row')).toBeNull();
    expect(q('candidate-data-deezer')).toBeNull();
    expect(q('candidate-data-deezer-row')).toBeNull();
    expect(q('candidate-fans-detail')!.textContent!.replace(/\s/g, ' ')).toContain('4,12 M');
    expect(q('candidate-rank')!.textContent!.replace(/\s/g, ' ')).toContain('846 k');
  });

  it('le détail n\'apparaît que déplié : playlists, réponses derrière le taux, proposants', () => {
    const value = candidate({
      source: 'contributor', proposedBy: 'Lucas', proposalCount: 2, inVote: true, releaseYear: 1995, playlistCount: 3, artistFoundPercent: 62,
      artistAnswerCount: 48, artistPoolTrackCount: 4,
    });
    const closed = render(value);
    for (const id of ['candidate-playlists', 'candidate-found-detail', 'candidate-votes', 'candidate-proposals']) expect(closed.q(id)).toBeNull();

    TestBed.resetTestingModule();
    const open = render(value, true);
    for (const id of ['candidate-playlists', 'candidate-found-detail', 'candidate-votes', 'candidate-proposals']) expect(open.q(id)).not.toBeNull();
  });

  it('un candidat proposé hors vote montre ses proposants dépliés, sans vote ni barre', () => {
    const { q, lines } = render(candidate({ source: 'contributor', proposedBy: 'Lucas', proposalCount: 3, inVote: false, rank: null, artistFans: null, releaseYear: null }), true);

    expect(lines()).toEqual([]);
    expect(q('candidate-detail-contributors')).not.toBeNull();
    expect(q('candidate-proposals')!.textContent).toContain('admin.candidates.indicator.proposedByFirst');
    expect(q('candidate-vote-summary')).toBeNull();
    expect(q('candidate-votes')).toBeNull();
  });

  it('émet le repli ou le dépli au toucher de la bande, et dit son état', () => {
    const { q, toggled, fixture } = render(candidate({ rank: 10, playlistCount: 2 }));
    expect(q('candidate-indicators')!.getAttribute('aria-expanded')).toBe('false');

    q('candidate-indicators')!.click();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    expect(toggled).toHaveLength(1);
    expect(q('candidate-indicators')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('sans détail au-delà des fans, la bande n\'est pas dépliable', () => {
    const { q } = render(candidate({ rank: null, artistFans: 5, playlistCount: null, artistFoundPercent: null, proposalCount: 0, inVote: false }));

    expect((q('candidate-indicators') as HTMLButtonElement).disabled).toBe(true);
    expect(q('candidate-indicators')!.getAttribute('aria-expanded')).toBeNull();
  });

  it('ouvert mais plus dépliable : pas de panneau, que personne ne pourrait replier', () => {
    const { q } = render(candidate({ rank: null, artistFans: 5, playlistCount: null, artistFoundPercent: null, proposalCount: 0, inVote: false }), true);

    expect(q('candidate-details')).toBeNull();
  });

  it('une bande sans aucune donnée ne montre aucune pastille', () => {
    const { lines } = render(candidate({ rank: null, artistFans: null, releaseYear: null }));

    expect(lines()).toEqual([]);
  });

  describe('pastille YouTube', () => {
    const withVideo = { youtubeVideoId: 'abc', youtubeState: 'found' as const };

    it('lue : logo et vues en entier avec séparateur, seule sur la ligne', () => {
      const { q, lines } = render(candidate({ ...withVideo, rank: 845_000, artistFans: 4_100_000 }),
        false, { videosConfigured: true, video: videoDetail({ views: 1_873_402_551 }) });

      expect(lines().filter(id => id!.includes('youtube') && !id!.endsWith('-row'))).toEqual(['candidate-data-youtube']);
      expect(q('candidate-youtube-views')!.textContent!.replace(/\s/g, ' ').trim()).toBe('1 873 402 551');
      expect(q('source-logo-youtube')!.getAttribute('src')).toBe('logos/youtube-logo.png');
      expect(q('candidate-data-youtube')!.style.background).toContain('--rgb-youtube');
    });

    it('chargement : barre grise sans texte, la bande reste utilisable', () => {
      const { q, toggled } = render(candidate({ ...withVideo, rank: 1 }), false, { videosConfigured: true, videosLoading: true });

      expect(q('candidate-youtube-loading')).not.toBeNull();
      // Aucun texte visible : seul le nom de la source, pour les lecteurs d'écran.
      expect(q('candidate-youtube-loading')!.textContent!.trim()).toBe('admin.candidates.dataSource.youtube');
      expect(q('candidate-youtube-loading-bar')!.className).toContain('motion-reduce:animate-none');
      q('candidate-indicators')!.click();
      expect(toggled).toEqual([1]);
    });

    it('plusieurs vidéos : les vues seulement, ni point ni mot dans la ligne (l\'alerte est dans le détail)', () => {
      const { q } = render(candidate({ youtubeVideoId: 'abc', youtubeState: 'ambiguous' }), false, { videosConfigured: true, video: videoDetail({ views: 847_220 }) });

      expect(q('candidate-youtube-ambiguous')).not.toBeNull();
      expect(q('candidate-youtube-views')).not.toBeNull();
      expect(q('candidate-youtube-ambiguous-mark')).toBeNull();
    });

    it('introuvable, et vidéo indisponible (identifiant absent de la lecture)', () => {
      const missing = render(candidate({ youtubeState: 'missing' }), false, { videosConfigured: true });
      expect(missing.q('candidate-youtube-missing')).not.toBeNull();

      TestBed.resetTestingModule();
      const gone = render(candidate(withVideo), false, { videosConfigured: true, video: null });
      expect(gone.q('candidate-youtube-gone')).not.toBeNull();
    });

    it('aucune pastille : sans clé, sans donnée, ou clip retiré', () => {
      const off = render(candidate({ ...withVideo, rank: 5 }), false, { videosConfigured: false, video: videoDetail() });
      expect(off.q('candidate-data-youtube')).toBeNull();
      expect(off.q('candidate-data-youtube-row')).toBeNull();

      TestBed.resetTestingModule();
      const none = render(candidate({ rank: 5 }), false, { videosConfigured: true });
      expect(none.q('candidate-data-youtube-row')).toBeNull();

      TestBed.resetTestingModule();
      const cleared = render(candidate({ youtubeVideoId: null, youtubeState: 'cleared', rank: 5 }), false, { videosConfigured: true });
      expect(cleared.q('candidate-data-youtube-row')).toBeNull();
    });

    it('YouTube qui ne répond pas, relectures épuisées : la pastille le dit (pas « vidéo indisponible » ni la barre de lecture)', () => {
      const { q } = render(candidate(withVideo), false, { videosConfigured: true, video: null, videosLoading: false, videosUnavailable: true });

      expect(q('candidate-youtube-unavailable')).not.toBeNull();
      expect(q('candidate-youtube-unavailable')!.getAttribute('title')).toBe('admin.candidates.indicator.youtubeTitle.unavailable');
      expect(q('candidate-youtube-gone')).toBeNull();
      expect(q('candidate-youtube-loading')).toBeNull();
    });

    it('aucune vidéo retenue (retirée ou jamais cherchée) : pas de pastille, mais le bloc du panneau (pour coller un lien)', () => {
      for (const state of ['cleared', null] as const) {
        TestBed.resetTestingModule();
        const closed = render(candidate({ youtubeVideoId: null, youtubeState: state }), false, { videosConfigured: true });
        expect(closed.q('candidate-data-youtube-row')).toBeNull();
        expect(closed.q('candidate-data-youtube')).toBeNull();

        TestBed.resetTestingModule();
        const open = render(candidate({ youtubeVideoId: null, youtubeState: state }), true, { videosConfigured: true });
        expect(open.q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('none');
        expect(open.q('candidate-youtube-change')).not.toBeNull();
        expect(open.q('candidate-youtube-remove')).toBeNull();
      }
    });

    it('retirer la vidéo d\'un morceau pas lu (le bloc disparaît entièrement) ne casse pas : le focus va au bouton de la ligne', async () => {
      const { q, fixture, el } = render(candidate({ rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' }), true, { video: videoDetail(), videosConfigured: true });
      document.body.append(el);
      q('candidate-youtube-remove')!.click();

      fixture.componentRef.setInput('candidate', candidate({ rank: 10, status: 'pending', youtubeVideoId: null, youtubeState: 'cleared' }));
      fixture.detectChanges();
      await fixture.whenStable();

      expect(q('candidate-youtube-panel')).toBeNull();
      el.remove();
    });

    it('aucune vidéo retenue : rien de YouTube sans clé, ni sur un morceau pas encore lu', () => {
      const off = render(candidate({ youtubeVideoId: null, youtubeState: 'cleared', rank: 5 }), true, { videosConfigured: false });
      expect(off.q('candidate-youtube-panel')).toBeNull();

      TestBed.resetTestingModule();
      const pending = render(candidate({ status: 'pending', youtubeVideoId: null, youtubeState: null }), true, { videosConfigured: true });
      expect(pending.q('candidate-youtube-panel')).toBeNull();
    });

    it('placement : une seconde rangée sous lg, un emplacement fixe dès lg, un seul rendu actif', () => {
      const { q, el } = render(candidate({ ...withVideo, rank: 5 }), false, { videosConfigured: true, video: videoDetail() });

      expect(q('candidate-pills-row')!.className).toContain('lg:hidden');
      expect(q('candidate-indicators')!.querySelector('[class*="lg:w-72"]')).not.toBeNull();
      expect(el.querySelectorAll('button')).toHaveLength(2);
    });

    it('colonne de PC : la pastille garde son emplacement (shrink-0), calé à gauche', () => {
      const { q } = render(candidate({ ...withVideo, rank: 5 }), false, { videosConfigured: true, video: videoDetail() });
      const slots = Array.from(q('candidate-indicators')!.querySelectorAll(':scope > span')).map(s => s.className);

      expect(slots[0]).toContain('lg:shrink-0');
      expect(slots[0]).toContain('justify-start');
    });

    it('chaque data-testid est unique dans le DOM : la copie de la seconde rangée porte le suffixe -row', () => {
      const { el, q } = render(candidate({ ...withVideo, rank: 5 }), false, { videosConfigured: true, video: videoDetail({ views: 1_000_000 }) });
      const ids = Array.from(el.querySelectorAll('[data-testid]')).map(n => n.getAttribute('data-testid'));

      expect(new Set(ids).size).toBe(ids.length);
      expect(q('candidate-data-youtube-row')).not.toBeNull();
      expect(q('candidate-youtube-views-row')!.textContent!.replace(/\s/g, ' ').trim()).toBe('1 000 000');
    });

    it('nom accessible : YouTube est dit en texte masqué, l\'infobulle est une phrase traduite par état', () => {
      const { q } = render(candidate({ youtubeVideoId: 'abc', youtubeState: 'ambiguous' }), false, { videosConfigured: true, video: videoDetail() });

      expect(q('candidate-youtube-ambiguous')!.querySelector('.sr-only')!.textContent).toContain('admin.candidates.dataSource.youtube');
      expect(q('candidate-youtube-ambiguous')!.getAttribute('title')).toBe('admin.candidates.indicator.youtubeTitle.ambiguous');
    });

    it('seconde rangée : vraie hauteur tactile de 44 px (min-h-11), sans calque positionné, colonnes de la case comprises sous lg', () => {
      const { q } = render(candidate({ ...withVideo, rank: 5 }), false, { videosConfigured: true, video: videoDetail() });
      const cls = q('candidate-pills-row')!.className;

      expect(cls).toContain('min-h-11');
      expect(cls).not.toContain('before:');
      expect(cls).not.toContain('relative');
      expect(cls).toContain('col-start-2 col-span-4');
    });

    it('rend la bande dépliable (le panneau sert à coller un lien) dès que YouTube est branché et le candidat lu', () => {
      const closed = render(candidate({ rank: null, artistFans: null }), false, { videosConfigured: true });
      expect((closed.q('candidate-indicators') as HTMLButtonElement).disabled).toBe(false);

      TestBed.resetTestingModule();
      const off = render(candidate({ rank: null, artistFans: null }), false, { videosConfigured: false });
      expect((off.q('candidate-indicators') as HTMLButtonElement).disabled).toBe(true);
    });
  });
  it('le panneau déplié porte le bloc YouTube en dernier, et relaie ses actions', () => {
    const { q, el, fixture } = render(candidate({ rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' }), true, { video: videoDetail(), videosConfigured: true });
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
    const { q } = render(candidate({ rank: 10, youtubeVideoId: 'abc', youtubeState: 'found' }), true, { video: videoDetail(), videosConfigured: false });

    expect(q('candidate-youtube-panel')).toBeNull();
  });


  it('déplié, la tuile MusicBrainz dit reprise, live, première sortie et pays, et mène à la fiche', () => {
    const recording = { recordingId: 'abc', year: 2001, country: 'US', isCover: true, isLive: true };
    const { q } = render(candidate({ musicBrainz: recording }), true);

    expect(q('candidate-recording-cover')).not.toBeNull();
    expect(q('candidate-recording-live')).not.toBeNull();
    expect(q('candidate-recording-year')!.textContent).toContain('2001');
    expect(q('candidate-recording-country')!.textContent).toContain('États-Unis');
    const link = q('candidate-recording-open') as HTMLAnchorElement;
    expect(link.href).toBe('https://musicbrainz.org/recording/abc');
    expect(link.rel).toBe('noopener noreferrer');
  });

  it('pas de tuile MusicBrainz sans fiche ni ligne repliée ; ce qui est inconnu n\'est pas écrit', () => {
    expect(render(candidate(), true).q('candidate-musicbrainz-detail')).toBeNull();

    TestBed.resetTestingModule();
    const recording = { recordingId: 'abc', year: null, country: null, isCover: false, isLive: false };
    expect(render(candidate({ musicBrainz: recording })).q('candidate-musicbrainz-detail')).toBeNull();

    TestBed.resetTestingModule();
    const open = render(candidate({ musicBrainz: recording }), true);
    expect(open.q('candidate-recording-open')).not.toBeNull();
    for (const id of ['candidate-recording-cover', 'candidate-recording-live', 'candidate-recording-year', 'candidate-recording-country']) expect(open.q(id)).toBeNull();
  });
});

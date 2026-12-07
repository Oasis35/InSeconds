import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Candidate } from '../../../domain/candidates';
import { candidate } from '../../../data-access/testing/fake-catalogue-api';
import { CandidateIndicatorsComponent } from './candidate-indicators.component';

describe('CandidateIndicatorsComponent', () => {
  function render(value: Candidate, open = false) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateIndicatorsComponent);
    fixture.componentRef.setInput('candidate', value);
    fixture.componentRef.setInput('open', open);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toggled: number[] = [];
    fixture.componentInstance.toggled.subscribe(() => toggled.push(1));
    const q = (testid: string) => el.querySelector<HTMLElement>(`[data-testid="${testid}"]`);
    const lines = () => Array.from(el.querySelectorAll('[data-testid^="candidate-data-"]')).map(l => l.getAttribute('data-testid'));
    return { el, q, lines, toggled, fixture };
  }

  it('range les lignes Contributeurs, Joueurs, Deezer, et ne crée pas celles sans donnée', () => {
    const full = render(candidate({ inVote: true, voteResultReady: true, votes: { yes: 5, no: 2, unknown: 1 }, artistFoundPercent: 62, rank: 845_000, artistFans: 4_100_000 }));
    expect(full.lines()).toEqual(['candidate-data-contributors', 'candidate-data-players', 'candidate-data-deezer']);

    TestBed.resetTestingModule();
    expect(render(candidate({ rank: null, artistFans: 4_100_000 })).lines()).toEqual(['candidate-data-deezer']);

    TestBed.resetTestingModule();
    expect(render(candidate({ rank: 845_000, artistFans: null })).lines()).toEqual(['candidate-data-deezer']);
  });

  it('sans fans mais avec un rang, la pastille Deezer reste et montre le rang seul', () => {
    const { q } = render(candidate({ rank: 1_000_000, artistFans: null }));
    expect(q('candidate-data-deezer')).not.toBeNull();
    expect(q('candidate-rank-chip')).not.toBeNull();
    expect(q('candidate-fans')).toBeNull();
  });

  it('montre le logo de Deezer, jamais son nom en texte', () => {
    const { q } = render(candidate({ artistFans: 10 }));

    expect(q('source-logo-deezer')!.getAttribute('src')).toBe('logos/deezer.svg');
    expect(q('source-logo-deezer')!.getAttribute('alt')).toBe('Deezer');
  });

  it('abrège le rang et les fans selon la langue (« 846 k », « 4,12 M ») : rang et fans sur la pastille, sans les mots', () => {
    const { q } = render(candidate({ rank: 845_612, artistFans: 4_123_000 }), true);

    expect(q('candidate-fans')!.textContent!.replace(/\s/g, ' ')).toContain('4,12 M');
    expect(q('candidate-rank-chip')!.textContent!.replace(/\s/g, ' ')).toContain('846 k');
    expect(q('candidate-rank')!.textContent!.replace(/\s/g, ' ')).toContain('846 k');
    expect(q('candidate-data-deezer')!.textContent).not.toContain('admin.candidates.indicator');
  });

  it('replié, le rang est sur la pastille mais pas son détail', () => {
    const { q } = render(candidate({ rank: 845_612, artistFans: 4_123_000 }));

    expect(q('candidate-rank-chip')).not.toBeNull();
    expect(q('candidate-rank')).toBeNull();
  });

  it('le taux de l\'artiste est un pourcentage dans la pastille bleu glace de nos joueurs, avec son nom en infobulle', () => {
    const { q } = render(candidate({ artistFoundPercent: 62 }));

    expect(q('candidate-found')!.textContent).toContain('admin.candidates.indicator.percent');
    expect(q('candidate-data-players')!.parentElement!.style.background).toContain('--rgb-sky');
    expect(q('candidate-data-players')!.getAttribute('title')).toBe('admin.candidates.indicator.foundTitle');
  });

  it('un vote sous le minimum se lit en gris, « N voix », sans « oui sur total »', () => {
    const { q } = render(candidate({ inVote: true, voteResultReady: false, votes: { yes: 1, no: 0, unknown: 1 } }));

    expect(q('candidate-vote-summary')!.textContent).toContain('admin.candidates.indicator.voteFew');
    expect(q('candidate-vote-summary')!.textContent).not.toContain('voteYes');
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

  it('la pastille Deezer garde sa colonne de PC, à côté de celle de nos joueurs, même seule', () => {
    const { q } = render(candidate({ rank: 10, artistFans: 5, artistFoundPercent: null }));

    expect(q('candidate-data-deezer')!.parentElement!.className).toContain('lg:w-44');
  });

  it('la pastille Deezer est un bloc à fond violet léger, même seule, sur téléphone et sur PC', () => {
    const { q } = render(candidate({ rank: 10, artistFans: 5, artistFoundPercent: null, votes: { yes: 0, no: 0, unknown: 0 } }));
    const block = q('candidate-data-deezer')!;

    expect(block.style.background).toContain('--rgb-violet');
    expect(block.style.background).toContain('0.14');
  });

  it('une bande sans aucune donnée ne montre aucune pastille', () => {
    const { lines } = render(candidate({ rank: null, artistFans: null, releaseYear: null }));

    expect(lines()).toEqual([]);
  });
});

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
    expect(render(candidate({ rank: 845_000, artistFans: null })).lines()).toEqual(['candidate-data-deezer']);
  });

  it('montre le logo de Deezer, jamais son nom en texte', () => {
    const { q } = render(candidate({ rank: 10 }));

    expect(q('source-logo-deezer')!.getAttribute('src')).toBe('logos/deezer.svg');
    expect(q('source-logo-deezer')!.getAttribute('alt')).toBe('Deezer');
  });

  it('abrège le rang et les fans selon la langue (« 846 k », « 4,12 M »)', () => {
    const { q } = render(candidate({ rank: 845_612, artistFans: 4_123_000 }));

    expect(q('candidate-rank')!.textContent!.replace(/\s/g, ' ')).toContain('846 k');
    expect(q('candidate-fans')!.textContent!.replace(/\s/g, ' ')).toContain('4,12 M');
  });

  it('le taux de l\'artiste est un pourcentage, en violet (la couleur des autres joueurs)', () => {
    const { q } = render(candidate({ artistFoundPercent: 62 }));

    expect(q('candidate-found')!.textContent).toContain('admin.candidates.indicator.percent');
    expect(q('candidate-found')!.querySelector<HTMLElement>('span:last-child')!.style.color).toBe('var(--color-violet)');
  });

  it('un vote sous le minimum se lit en gris, « N voix », sans « oui sur total »', () => {
    const { q } = render(candidate({ inVote: true, voteResultReady: false, votes: { yes: 1, no: 0, unknown: 1 } }));

    expect(q('candidate-vote-summary')!.textContent).toContain('admin.candidates.indicator.voteFew');
    expect(q('candidate-vote-summary')!.textContent).not.toContain('voteYes');
  });

  it('le détail n\'apparaît que déplié : année, playlists, réponses derrière le taux, proposants', () => {
    const value = candidate({
      source: 'contributor', proposedBy: 'Lucas', proposalCount: 2, inVote: true, releaseYear: 1995, playlistCount: 3, artistFoundPercent: 62,
      artistAnswerCount: 48, artistPoolTrackCount: 4,
    });
    const closed = render(value);
    for (const id of ['candidate-year', 'candidate-playlists', 'candidate-found-detail', 'candidate-votes', 'candidate-proposals']) expect(closed.q(id)).toBeNull();

    TestBed.resetTestingModule();
    const open = render(value, true);
    for (const id of ['candidate-year', 'candidate-playlists', 'candidate-found-detail', 'candidate-votes', 'candidate-proposals']) expect(open.q(id)).not.toBeNull();
  });

  it('un candidat proposé hors vote montre ses proposants dépliés, sans vote ni barre', () => {
    const { q, lines } = render(candidate({ source: 'contributor', proposedBy: 'Lucas', proposalCount: 3, inVote: false, rank: null, artistFans: null, releaseYear: null }), true);

    expect(lines()).toEqual(['candidate-data-contributors']);
    expect(q('candidate-proposals')!.textContent).toContain('admin.candidates.indicator.proposedByFirst');
    expect(q('candidate-vote-summary')).toBeNull();
    expect(q('candidate-votes')).toBeNull();
  });

  it('émet le repli ou le dépli au toucher de la bande, et dit son état', () => {
    const { q, toggled, fixture } = render(candidate({ rank: 10 }));
    expect(q('candidate-indicators')!.getAttribute('aria-expanded')).toBe('false');

    q('candidate-indicators')!.click();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();

    expect(toggled).toHaveLength(1);
    expect(q('candidate-indicators')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('place les colonnes de la source sur PC : chacune a la sienne, même quand sa voisine est absente', () => {
    const { q } = render(candidate({ rank: 10, artistFans: 5 }));

    expect(q('candidate-data-deezer')!.className).toContain('@min-[40rem]:col-start-3');
  });

  it('sur téléphone, la ligne Deezer est un bloc à fond violet léger, sans fond en colonnes sur PC', () => {
    const { q } = render(candidate({ rank: 10, artistFans: 5 }));
    const classes = q('candidate-data-deezer')!.className;

    expect(classes).toContain('not-first:bg-[rgb(var(--rgb-violet)/0.14)]');
    expect(classes).toContain('@min-[40rem]:not-first:bg-transparent');
  });

  it('une bande sans aucune donnée ne montre que « Détails »', () => {
    const { el, lines } = render(candidate({ rank: null, artistFans: null, releaseYear: null }));

    expect(lines()).toEqual([]);
    expect(el.textContent).toContain('admin.candidates.indicator.details');
  });
});

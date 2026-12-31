import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { Candidate } from '../../../domain/candidates';
import { candidate, videoDetail } from '../../../data-access/testing/fake-catalogue-api';
import { CandidateListComponent } from './candidate-list.component';

describe('CandidateListComponent', () => {
  function render(candidates: Candidate[], selectedIds: number[] = [], dismissedView = false, inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateListComponent);
    fixture.componentRef.setInput('candidates', candidates);
    fixture.componentRef.setInput('selectedIds', selectedIds);
    fixture.componentRef.setInput('dismissedView', dismissedView);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const toggled: number[] = [];
    const listened: number[] = [];
    const added: number[] = [];
    const dismissed: number[] = [];
    const restored: number[] = [];
    fixture.componentInstance.selectionToggle.subscribe(id => toggled.push(id));
    fixture.componentInstance.listen.subscribe(c => listened.push(c.id));
    fixture.componentInstance.add.subscribe(id => added.push(id));
    fixture.componentInstance.dismiss.subscribe(id => dismissed.push(id));
    fixture.componentInstance.restore.subscribe(id => restored.push(id));
    const rows = () => Array.from(el.querySelectorAll('[data-testid="candidate"]'));
    return { el, rows, toggled, listened, added, dismissed, restored, fixture };
  }

  it('propose « Au vote » sur une ligne à traiter, grisé si on ne peut pas la soumettre', () => {
    const { rows, el } = render([candidate({ id: 1 }), candidate({ id: 2, preview: 'missing' })]);
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('[data-testid="candidate-vote"]'));

    expect(buttons.map(b => b.disabled)).toEqual([false, true]);
    expect(rows()[0].querySelector('[data-testid="candidate-withdraw"]')).toBeNull();
  });

  it('émet le vote d\'une ligne, et le retrait d\'une ligne au vote', () => {
    const fixtureRender = render([candidate({ id: 1 }), candidate({ id: 2, inVote: true })]);
    const voted: number[] = [];
    const withdrawn: number[] = [];
    fixtureRender.fixture.componentInstance.vote.subscribe(id => voted.push(id));
    fixtureRender.fixture.componentInstance.withdraw.subscribe(id => withdrawn.push(id));

    fixtureRender.rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-vote"]')!.click();
    fixtureRender.fixture.componentRef.setInput('busy', false);
    fixtureRender.rows()[1].querySelector<HTMLButtonElement>('[data-testid="candidate-withdraw"]')!.click();

    expect(voted).toEqual([1]);
    expect(withdrawn).toEqual([2]);
  });

  /** Touche le titre d'une ligne : elle se déplie (ou se replie). */
  function toggleRow(row: Element, fixture: { detectChanges: () => void }): void {
    row.querySelector<HTMLButtonElement>('[data-testid="candidate-title-toggle"]')!.click();
    fixture.detectChanges();
  }

  it('montre les totaux du vote une fois la ligne dépliée, lisibles une fois le minimum atteint', () => {
    const { rows, fixture } = render([candidate({ id: 1, inVote: true, voteResultReady: true, votes: { yes: 5, no: 2, unknown: 1 } })]);
    expect(rows()[0].querySelector('[data-testid="candidate-votes"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-vote-summary"]')).toBeNull();

    toggleRow(rows()[0], fixture);
    const votes = rows()[0].querySelector('[data-testid="candidate-votes"]')!;

    expect(votes.getAttribute('data-ready')).toBe('true');
    expect(votes.querySelector('[data-testid="candidate-vote-totals"]')!.textContent).toContain('admin.candidates.voteAnswer.yes');
    expect(votes.querySelector('[data-testid="candidate-vote-few"]')).toBeNull();
  });

  it('écrit les pseudos à côté de chaque réponse, sans ligne pour une réponse sans voix', () => {
    const { rows, fixture } = render([candidate({ id: 1, inVote: true, votes: { yes: 2, no: 0, unknown: 1 }, voters: { yes: ['Marie', 'Lucas'], no: [], unknown: ['Jules'] } })]);

    toggleRow(rows()[0], fixture);
    const votes = rows()[0].querySelector('[data-testid="candidate-votes"]')!;

    expect(votes.querySelector('[data-testid="candidate-vote-yes"]')!.textContent).toContain('Marie, Lucas');
    expect(votes.querySelector('[data-testid="candidate-vote-unknown"]')!.textContent).toContain('Jules');
    expect(votes.querySelector('[data-testid="candidate-vote-no"]')).toBeNull();
  });

  it('grise les totaux sous le minimum de votes et le dit', () => {
    const { rows, fixture } = render([candidate({ id: 1, inVote: true, voteResultReady: false, votes: { yes: 1, no: 1, unknown: 0 } })]);

    toggleRow(rows()[0], fixture);
    const votes = rows()[0].querySelector('[data-testid="candidate-votes"]')!;

    expect(votes.getAttribute('data-ready')).toBe('false');
    expect(votes.querySelector('[data-testid="candidate-vote-few"]')).not.toBeNull();
    expect(votes.querySelector<HTMLElement>('[data-testid="candidate-vote-names"]')!.style.color).toBe('var(--text-muted)');
  });

  it('ne montre aucune ligne de vote pour un candidat hors vote, ni dans la vue des écartés', () => {
    const { rows, fixture } = render([candidate({ id: 1 })]);
    toggleRow(rows()[0], fixture);
    expect(rows()[0].querySelector('[data-testid="candidate-data-contributors"]')).toBeNull();
    TestBed.resetTestingModule();
    const dismissed = render([candidate({ id: 1, inVote: true, isDismissed: true })], [], true);
    toggleRow(dismissed.rows()[0], dismissed.fixture);
    expect(dismissed.rows()[0].querySelector('[data-testid="candidate-data-contributors"]')).toBeNull();
  });

  it('la ligne ne montre que les chiffres Deezer, sans le vote ni le taux des joueurs', () => {
    const { rows } = render([candidate({ id: 1, inVote: true, voteResultReady: true, votes: { yes: 5, no: 2, unknown: 1 }, artistFoundPercent: 62, artistFans: 4_100_000, rank: 500_000 })]);

    expect(Array.from(rows()[0].querySelectorAll('[data-testid^="candidate-data-"]')).map(l => l.getAttribute('data-testid'))).toEqual(['candidate-data-deezer']);
    expect(rows()[0].querySelector('[data-testid="candidate-found-detail"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-vote-short"]')!.textContent).toContain('admin.candidates.voteShort');
  });

  it('au vote sans aucune voix : la ligne dit seulement « Au vote »', () => {
    const { rows } = render([candidate({ id: 1, inVote: true })]);

    expect(rows()[0].querySelector('[data-testid="candidate-vote-short"]')!.textContent).toContain('admin.candidates.inVote');
  });

  it('le détail ajoute les playlists suivies, les réponses derrière le taux et les proposants', () => {
    const { rows, fixture } = render([candidate({
      id: 1, source: 'contributor', proposedBy: 'Lucas', proposalCount: 3, releaseYear: 1995, playlistCount: 2, artistFoundPercent: 62,
      artistAnswerCount: 48, artistPoolTrackCount: 4, inVote: true,
    })]);
    toggleRow(rows()[0], fixture);

    expect(rows()[0].querySelector('[data-testid="candidate-playlists"]')).not.toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-found-detail"]')).not.toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-proposals"]')!.textContent).toContain('admin.candidates.indicator.proposedByFirst');
  });

  it('un candidat pas encore lu ne se déplie pas et n\'a aucun chiffre', () => {
    const { rows } = render([candidate({ id: 1, status: 'pending', preview: 'unknown', rank: null, releaseYear: null })]);

    expect(rows()[0].querySelector('[data-testid="candidate-title-toggle"]')).toBeNull();
    expect(rows()[0].querySelector('app-candidate-figures')).toBeNull();
  });

  it('sans mode sélection, aucune case ; la ligne commence par le ▶ et ne montre pas la priorité', () => {
    const { rows } = render([candidate({ id: 1, priority: 'A' })]);

    expect(rows()[0].querySelector('[data-testid="candidate-check"]')).toBeNull();
    expect(rows()[0].firstElementChild!.firstElementChild!.getAttribute('data-testid')).toBe('candidate-listen');
    expect(rows()[0].querySelector('[data-testid="candidate-priority"]')).toBeNull();
  });

  it('en mode sélection, la case passe devant le ▶', () => {
    const { rows } = render([candidate({ id: 1 })], [], false, { selecting: true });

    expect(rows()[0].firstElementChild!.firstElementChild!.querySelector('[data-testid="candidate-check"]')).not.toBeNull();
  });

  it('les boutons sont des icônes de 44 px, avec une infobulle et un nom accessible', () => {
    const { el } = render([candidate({ id: 1 })]);

    for (const id of ['candidate-add', 'candidate-vote', 'candidate-dismiss']) {
      const button = el.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      expect(button.style.minHeight).toBe('2.75rem');
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button.textContent!.trim()).toBe('');
      expect(button.getAttribute('aria-label')).toContain('admin.candidates');
      expect(button.getAttribute('title')).toBe(button.getAttribute('aria-label'));
    }
  });

  it('dit l\'année du morceau sur la ligne de l\'artiste, et rien sans année', () => {
    const { rows } = render([candidate({ id: 1, releaseYear: 1995 }), candidate({ id: 2, releaseYear: null })]);

    expect(rows()[0].querySelector('[data-testid="candidate-year-line"]')!.textContent).toBe('1995');
    expect(rows()[1].querySelector('[data-testid="candidate-year-line"]')).toBeNull();
  });

  it('« Retirer du vote » est une icône aussi, avec son nom accessible', () => {
    const { rows } = render([candidate({ id: 1, inVote: true })]);
    const button = rows()[0].querySelector<HTMLElement>('[data-testid="candidate-withdraw"]')!;

    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBe('admin.candidates.withdrawOne');
  });

  it('la vue des écartés porte « Remettre » en icône', () => {
    const { rows } = render([candidate({ id: 1 })], [], true);
    const button = rows()[0].querySelector<HTMLElement>('[data-testid="candidate-restore"]')!;

    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.getAttribute('aria-label')).toBe('admin.candidates.restoreOne');
  });

  it('ne dit l\'origine que pour un morceau de contributeur', () => {
    const { rows } = render([candidate({ id: 1, source: 'suggestion' }), candidate({ id: 2, source: 'contributor' }), candidate({ id: 3 })]);

    expect(rows().map(r => r.querySelector('[data-testid="candidate-source"]')?.textContent?.trim()))
      .toEqual([undefined, 'admin.candidates.origin.contributor', undefined]);
  });

  it('nomme le contributeur qui a proposé le morceau', () => {
    const { rows } = render([
      candidate({ id: 1, source: 'contributor', proposedBy: 'Lucas', proposalCount: 1 }),
      candidate({ id: 2, source: 'contributor', proposedBy: null, proposalCount: 2 }),
    ]);

    expect(rows().map(r => r.querySelector('[data-testid="candidate-source"]')?.textContent?.trim()))
      .toEqual(['admin.candidates.origin.contributorBy', 'admin.candidates.origin.contributor']);
  });

  it('émet l\'écoute et la case cochée', () => {
    const { rows, toggled, listened } = render([candidate({ id: 7 })], [], false, { selecting: true });

    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();

    expect(listened).toEqual([7]);
    expect(toggled).toEqual([7]);
  });

  it('grise le ▶ et la case d\'un candidat qu\'on ne peut pas ajouter, et dit pourquoi', () => {
    const { rows } = render([
      candidate({ id: 1, status: 'pending', preview: 'unknown', artist: null, title: null }),
      candidate({ id: 2, preview: 'missing' }),
      candidate({ id: 3, inCatalogue: true }),
      candidate({ id: 4, isAdding: true }),
      candidate({ id: 5, status: 'not_found', preview: 'unknown', artist: null, title: null }),
    ], [], false, { selecting: true });

    const notes = rows().map(r => r.querySelector('[data-testid="candidate-note"]')?.textContent?.trim());
    expect(notes).toEqual([
      'admin.candidates.reading', 'admin.candidates.noPreview', 'admin.candidates.inCatalogue', 'admin.candidates.adding', 'admin.candidates.notFound',
    ]);
    expect(rows().every(r => r.querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.disabled)).toBe(true);
    expect(rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.disabled).toBe(true);
  });

  it('ne marque que la ligne écoutée, sans barre de lecture ni temps écoulé', () => {
    const { rows, el } = render([candidate({ id: 1 }), candidate({ id: 2 })], [], false, { activeId: 2, playing: true });

    expect(rows()[0].getAttribute('data-active')).toBeNull();
    expect(rows()[1].getAttribute('data-active')).toBe('true');
    expect(el.querySelector('[data-testid="candidate-progress"], [data-testid="candidate-elapsed"], [data-testid="candidate-card"]')).toBeNull();
    expect(rows()[1].querySelector('[data-testid="candidate-listen"]')!.textContent).toContain('❚❚');
    expect(rows()[0].querySelector('[data-testid="candidate-listen"]')!.textContent).toContain('▶');
  });

  it('dit que l\'extrait se charge sur le ▶ lui-même', () => {
    const { rows } = render([candidate({ id: 1 })], [], false, { activeId: 1, loading: true });

    expect(rows()[0].querySelector('[data-testid="candidate-listen"]')!.textContent).toContain('…');
  });

  it('émet Ajouter et Écarter de la ligne ouverte', () => {
    const { rows, added, dismissed } = render([candidate({ id: 5 })], [], false, { activeId: 5 });
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!.click();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-dismiss"]')!.click();
    expect(added).toEqual([5]);
    expect(dismissed).toEqual([5]);
  });

  it('porte Ajouter et Écarter sur chaque ligne, sans écoute ni ligne ouverte', () => {
    const { rows, added, dismissed } = render([candidate({ id: 1 }), candidate({ id: 2 })]);

    expect(rows().every(r => r.querySelector('[data-testid="candidate-add"]') && r.querySelector('[data-testid="candidate-dismiss"]'))).toBe(true);
    rows()[1].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!.click();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-dismiss"]')!.click();
    expect(added).toEqual([2]);
    expect(dismissed).toEqual([1]);
  });

  it('montre « en cours » sur le bouton pressé et désactive sa ligne, pas de second envoi', () => {
    const { rows, added, fixture } = render([candidate({ id: 1 }), candidate({ id: 2 })], [], false, { selecting: true });
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!.click();
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();

    const add = rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!;
    expect(add.getAttribute('aria-label')).toBe('admin.candidates.working');
    expect(rows()[0].querySelector('[data-testid="candidate-dismiss"]')!.getAttribute('aria-label')).toBe('admin.candidates.dismiss');
    expect(rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.disabled).toBe(true);
    expect(rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.disabled).toBe(true);
    add.click();
    expect(added).toEqual([1]);
    // La garde de `press` elle-même, hors bouton désactivé.
    (fixture.componentInstance as unknown as { press(id: number, kind: 'add'): void }).press(1, 'add');
    expect(added).toEqual([1]);

    fixture.componentRef.setInput('busy', false);
    fixture.detectChanges();
    expect(rows()[0].querySelector('[data-testid="candidate-add"]')!.getAttribute('aria-label')).toBe('admin.candidates.addOne');
  });

  it('« Écarter » pressé passe en cours, « Ajouter » garde son libellé', () => {
    const { rows, fixture } = render([candidate({ id: 1 })]);
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-dismiss"]')!.click();
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(rows()[0].querySelector('[data-testid="candidate-add"]')!.getAttribute('aria-label')).toBe('admin.candidates.addOne');
    expect(rows()[0].querySelector('[data-testid="candidate-dismiss"]')!.getAttribute('aria-label')).toBe('admin.candidates.working');
  });

  it('« Remettre » pressé passe en cours', () => {
    const { rows, fixture } = render([candidate({ id: 2, isDismissed: true })], [], true);
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-restore"]')!.click();
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(rows()[0].querySelector('[data-testid="candidate-restore"]')!.getAttribute('aria-label')).toBe('admin.candidates.working');
  });

  it('grise Ajouter pour un candidat déjà au pool', () => {
    const { rows } = render([candidate({ id: 6, inCatalogue: true })], [], false, { activeId: 6 });

    expect(rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!.disabled).toBe(true);
  });

  it('grise les boutons pendant une action', () => {
    const { rows } = render([candidate({ id: 5 })], [], false, { activeId: 5, busy: true });

    expect(rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!.disabled).toBe(true);
    expect(rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-dismiss"]')!.disabled).toBe(true);
  });

  it('propose « Remettre » seulement, dans la vue des écartés', () => {
    const { rows, restored } = render([candidate({ id: 8, isDismissed: true })], [], true, { activeId: 8 });

    expect(rows()[0].querySelector('[data-testid="candidate-add"]')).toBeNull();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-restore"]')!.click();
    expect(restored).toEqual([8]);
  });

  it('dit que l\'extrait n\'a pas pu être lu', () => {
    const { rows } = render([candidate({ id: 3 })], [], false, { failedId: 3 });

    expect(rows()[0].querySelector('[data-testid="candidate-note"]')!.textContent).toContain('admin.candidates.listenFailed');
  });

  it('laisse tout cocher dans la vue des écartés, pour les remettre', () => {
    const { rows } = render([candidate({ id: 1, preview: 'missing', isDismissed: true })], [], true, { selecting: true });

    expect(rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.disabled).toBe(false);
  });

  it('au téléphone, le vote est dans la ligne dépliée : « Au vote », ou « Retirer »', () => {
    const { rows, fixture } = render([candidate({ id: 1 }), candidate({ id: 2, inVote: true })]);
    const voted: number[] = [];
    const withdrawn: number[] = [];
    fixture.componentInstance.vote.subscribe(id => voted.push(id));
    fixture.componentInstance.withdraw.subscribe(id => withdrawn.push(id));
    const button = (row: Element) => row.querySelector<HTMLButtonElement>('[data-testid="candidate-detail-vote"] button')!;

    toggleRow(rows()[0], fixture);
    toggleRow(rows()[1], fixture);
    expect(rows()[0].querySelector('[data-testid="candidate-detail-vote"]')!.className).toContain('lg:hidden');
    button(rows()[0]).click();
    button(rows()[1]).click();

    expect(voted).toEqual([1]);
    expect(withdrawn).toEqual([2]);
  });

  it('les boutons de vote de la ligne sont dans un conteneur masqué sous lg : l\'hôte appButton impose display:inline-flex', () => {
    const { rows } = render([candidate({ id: 1 })]);

    expect(rows()[0].querySelector('[data-testid="candidate-vote"]')!.parentElement!.className).toContain('hidden');
  });

  it('les fans sont à côté du rang, jamais en zéro quand Deezer n\'a pas répondu', () => {
    const { rows } = render([candidate({ id: 1, artistFans: 2_000 }), candidate({ id: 2, artistFans: null, rank: null })]);

    expect(rows()[0].querySelector('[data-testid="candidate-fans"]')).not.toBeNull();
    expect(rows()[1].querySelector('[data-testid="candidate-data-deezer"]')).toBeNull();
  });

  it('un écarté ne se vote plus : « Remettre » seul, sans vote dans le détail', () => {
    const { rows, fixture } = render([candidate({ id: 1, isDismissed: true })], [], true);
    toggleRow(rows()[0], fixture);

    expect(rows()[0].querySelector('[data-testid="candidate-detail-vote"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-restore"]')).not.toBeNull();
  });

  it('passe les vidéos à la ligne : les chiffres YouTube, aucun sans YouTube branché', () => {
    const c = candidate({ id: 7, rank: null, artistFans: null, youtubeVideoId: 'abc', youtubeState: 'found' });
    const on = render([c], [], false, { videosConfigured: true, videos: new Map([[7, videoDetail({ views: 3_482_117 })]]) });
    expect(on.el.querySelector('[data-testid="candidate-data-youtube"]')).not.toBeNull();

    TestBed.resetTestingModule();
    const off = render([c], [], false, { videosConfigured: false, videos: new Map([[7, videoDetail()]]) });
    expect(off.el.querySelector('[data-testid="candidate-data-youtube"]')).toBeNull();
  });

  it('le titre est un bouton qui déplie la ligne, et les chiffres laissent alors la place au détail', () => {
    const c = candidate({ id: 7, rank: 10, youtubeVideoId: null, youtubeState: null });
    const { el, fixture } = render([c], [], false, { videosConfigured: true });
    const toggle = el.querySelector<HTMLButtonElement>('[data-testid="candidate-title-toggle"]')!;

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('[data-testid="candidate-youtube-panel"]')).not.toBeNull();
    expect(el.querySelector('app-candidate-figures')).toBeNull();
  });

  it('sans détail ni vote possible, le titre n\'est pas un bouton', () => {
    const { el } = render([candidate({ id: 7, inCatalogue: true, rank: null, artistFans: null, artistFoundPercent: null, playlistCount: null, proposalCount: 0 })]);

    expect(el.querySelector('[data-testid="candidate-title-toggle"]')).toBeNull();
  });

  it('dit « reprise » ou « live » sous l\'artiste, et rien pour les autres', () => {
    const recording = { recordingId: 'abc', year: 2001, country: null, isCover: true, isLive: false };
    const { rows } = render([candidate({ id: 1, musicBrainz: recording }), candidate({ id: 2, musicBrainz: { ...recording, isCover: false } })]);

    expect(rows()[0].querySelector('[data-testid="candidate-recording-tags"]')!.textContent).toContain('admin.candidates.recording.cover');
    expect(rows()[1].querySelector('[data-testid="candidate-recording-tags"]')).toBeNull();
  });

  it('sans rien à comparer, ni bandeau ni note ; au mode sélection, pas de bandeau', () => {
    const { rows } = render([candidate({ id: 1 })]);
    expect(rows()[0].querySelector('[data-testid="candidate-compare"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-artist-note"]')).toBeNull();

    TestBed.resetTestingModule();
    const selecting = render([candidate({ id: 2, artistPoolTrackCount: 3 })], [], false, { selecting: true });
    expect(selecting.rows()[0].querySelector('[data-testid="candidate-compare"]')).toBeNull();
  });

  it('au téléphone, le bandeau « Comparer » ou « Voir » est sous la ligne et demande la fenêtre', () => {
    const { rows, fixture } = render([
      candidate({ id: 1, similar: { title: 'Papaoutai', inSas: false } }),
      candidate({ id: 2, artistPoolTrackCount: 3 }),
    ]);
    const asked: number[] = [];
    fixture.componentInstance.compareRequested.subscribe(id => asked.push(id));
    const band = (i: number) => rows()[i].querySelector<HTMLButtonElement>('[data-testid="candidate-compare"]')!;

    expect(band(0).className).toContain('lg:hidden');
    expect(band(0).textContent).toContain('admin.candidates.artist.compare');
    expect(band(0).style.border).toContain('--color-warn');
    expect(band(1).textContent).toContain('admin.candidates.artist.see');
    band(1).click();
    expect(asked).toEqual([2]);
  });

  it('sur PC, la ligne dépliée demande la liste et la montre sous YouTube ; repliée, elle le dit', () => {
    const { rows, fixture } = render([candidate({ id: 7, artistPoolTrackCount: 2 })], [], false, { videosConfigured: true });
    const asked: number[] = [];
    const closed: number[] = [];
    fixture.componentInstance.artistTracksRequested.subscribe(id => asked.push(id));
    fixture.componentInstance.rowClosed.subscribe(id => closed.push(id));

    toggleRow(rows()[0], fixture);

    const tile = rows()[0].querySelector('[data-testid="candidate-artist-tile"]')!;
    expect(tile.className).toContain('lg:block');
    expect(tile.previousElementSibling!.tagName.toLowerCase()).toBe('app-candidate-indicators');
    expect(asked).toEqual([7]);
    toggleRow(rows()[0], fixture);
    expect(closed).toEqual([7]);
  });
});

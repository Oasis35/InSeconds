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

  /** Touche la bande d'indicateurs d'une ligne : elle se déplie (ou se replie). */
  function toggleIndicators(row: Element, fixture: { detectChanges: () => void }): void {
    row.querySelector<HTMLButtonElement>('[data-testid="candidate-indicators"]')!.click();
    fixture.detectChanges();
  }

  it('montre les totaux du vote une fois la bande dépliée, lisibles une fois le minimum atteint', () => {
    const { rows, fixture } = render([candidate({ id: 1, inVote: true, voteResultReady: true, votes: { yes: 5, no: 2, unknown: 1 } })]);
    expect(rows()[0].querySelector('[data-testid="candidate-votes"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-vote-summary"]')).toBeNull();

    toggleIndicators(rows()[0], fixture);
    const votes = rows()[0].querySelector('[data-testid="candidate-votes"]')!;

    expect(votes.getAttribute('data-ready')).toBe('true');
    expect(votes.querySelector('[data-testid="candidate-vote-totals"]')!.textContent).toContain('admin.candidates.voteTotals');
    expect(votes.querySelector('[data-testid="candidate-vote-few"]')).toBeNull();
  });

  it('grise les totaux sous le minimum de votes et le dit', () => {
    const { rows, fixture } = render([candidate({ id: 1, inVote: true, voteResultReady: false, votes: { yes: 1, no: 1, unknown: 0 } })]);

    toggleIndicators(rows()[0], fixture);
    const votes = rows()[0].querySelector('[data-testid="candidate-votes"]')!;

    expect(votes.getAttribute('data-ready')).toBe('false');
    expect(votes.querySelector('[data-testid="candidate-vote-few"]')).not.toBeNull();
  });

  it('ne montre aucune ligne de vote pour un candidat hors vote, ni dans la vue des écartés', () => {
    const { rows, fixture } = render([candidate({ id: 1 })]);
    toggleIndicators(rows()[0], fixture);
    expect(rows()[0].querySelector('[data-testid="candidate-data-contributors"]')).toBeNull();
    TestBed.resetTestingModule();
    const dismissed = render([candidate({ id: 1, inVote: true, isDismissed: true })], [], true);
    toggleIndicators(dismissed.rows()[0], dismissed.fixture);
    expect(dismissed.rows()[0].querySelector('[data-testid="candidate-data-contributors"]')).toBeNull();
  });

  it('la ligne ne montre pas « nos joueurs » : seule la gélule Deezer (rang, fans) a sa place avec celle de YouTube', () => {
    const { rows } = render([candidate({ id: 1, inVote: true, voteResultReady: true, votes: { yes: 5, no: 2, unknown: 1 }, artistFoundPercent: 62, artistFans: 4_100_000, rank: 500_000 })]);

    expect(Array.from(rows()[0].querySelectorAll('[data-testid^="candidate-data-"]')).map(l => l.getAttribute('data-testid'))).toEqual(['candidate-data-deezer', 'candidate-data-deezer-row']);
    for (const id of ['candidate-vote-summary', 'candidate-found', 'candidate-rank-chip'])
      expect(rows()[0].querySelector(`[data-testid="${id}"]`)).toBeNull();
  });

  it('le détail ajoute les playlists suivies, les réponses derrière le taux et les proposants', () => {
    const { rows, fixture } = render([candidate({
      id: 1, source: 'contributor', proposedBy: 'Lucas', proposalCount: 3, releaseYear: 1995, playlistCount: 2, artistFoundPercent: 62,
      artistAnswerCount: 48, artistPoolTrackCount: 4, inVote: true,
    })]);
    toggleIndicators(rows()[0], fixture);

    expect(rows()[0].querySelector('[data-testid="candidate-year"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-playlists"]')).not.toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-found-detail"]')).not.toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-proposals"]')!.textContent).toContain('admin.candidates.indicator.proposedByFirst');
  });

  it('ne montre pas de bande pour un candidat pas encore lu', () => {
    const { rows } = render([candidate({ id: 1, status: 'pending', preview: 'unknown', rank: null, releaseYear: null })]);

    expect(rows()[0].querySelector('[data-testid="candidate-indicators"]')).toBeNull();
  });

  it('met la case à gauche, puis le ▶, puis le titre, et la priorité', () => {
    const { rows } = render([candidate({ id: 1, priority: 'A' })]);
    const children = Array.from(rows()[0].children);

    expect(children[0].querySelector('[data-testid="candidate-check"]')).not.toBeNull();
    expect(children[1].getAttribute('data-testid')).toBe('candidate-listen');
    expect(rows()[0].textContent).toContain('Titre');
    expect(rows()[0].querySelector('[data-testid="candidate-priority"]')!.textContent).toBe('A');
  });

  it('les boutons font 44 px, avec une infobulle et un nom accessible ; seul « Ajouter » porte un texte (sur PC)', () => {
    const { el } = render([candidate({ id: 1 })]);

    for (const id of ['candidate-add', 'candidate-vote', 'candidate-dismiss']) {
      const button = el.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      expect(button.style.minHeight).toBe('2.75rem');
      expect(button.querySelector('svg')).not.toBeNull();
      expect(button.textContent!.trim()).toBe(id === 'candidate-add' ? 'admin.candidates.addOne' : '');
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

  it('dit l\'origine de chaque candidat sur la ligne de l\'artiste', () => {
    const { rows } = render([candidate({ id: 1, source: 'suggestion' }), candidate({ id: 2, source: 'contributor' }), candidate({ id: 3 })]);

    expect(rows().map(r => r.querySelector('[data-testid="candidate-source"]')?.textContent?.trim()))
      .toEqual(['admin.candidates.origin.suggestion', 'admin.candidates.origin.contributor', 'admin.candidates.origin.manual']);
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
    const { rows, toggled, listened } = render([candidate({ id: 7 })]);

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
    ]);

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
    const { rows, added, fixture } = render([candidate({ id: 1 }), candidate({ id: 2 })]);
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
    const { rows } = render([candidate({ id: 1, preview: 'missing', isDismissed: true })], [], true);

    expect(rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.disabled).toBe(false);
  });

  it('le menu « ⋯ » du téléphone porte Au vote (ou Retirer) et Écarter, avec les mêmes appels que les boutons du PC', () => {
    const { rows, dismissed, fixture } = render([candidate({ id: 1 }), candidate({ id: 2, inVote: true })]);
    const voted: number[] = [];
    const withdrawn: number[] = [];
    fixture.componentInstance.vote.subscribe(id => voted.push(id));
    fixture.componentInstance.withdraw.subscribe(id => withdrawn.push(id));
    const open = (row: Element) => {
      row.querySelector<HTMLButtonElement>('[data-testid="candidate-more"]')!.click();
      fixture.detectChanges();
    };

    open(rows()[0]);
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-menu-vote"]')!.click();
    fixture.detectChanges();
    expect(voted).toEqual([1]);

    open(rows()[1]);
    expect(rows()[1].querySelector('[data-testid="candidate-menu-vote"]')).toBeNull();
    rows()[1].querySelector<HTMLButtonElement>('[data-testid="candidate-menu-withdraw"]')!.click();
    fixture.detectChanges();
    expect(withdrawn).toEqual([2]);

    open(rows()[1]);
    rows()[1].querySelector<HTMLButtonElement>('[data-testid="candidate-menu-dismiss"]')!.click();
    expect(dismissed).toEqual([2]);
  });

  it('les boutons du PC sont dans un conteneur masqué sous lg : l\'hôte appButton impose display:inline-flex, que `hidden` seul ne battrait pas', () => {
    const { rows } = render([candidate({ id: 1 })]);

    for (const id of ['candidate-vote', 'candidate-dismiss'])
      expect(rows()[0].querySelector(`[data-testid="${id}"]`)!.parentElement!.className).toContain('hidden');
    expect(rows()[0].querySelector('[data-testid="candidate-more"]')!.closest('app-candidate-row-menu')!.className).toContain('lg:hidden');
  });

  it('plus de fans Deezer sous le titre : ils sont dans la gélule Deezer, jamais en zéro quand Deezer n\'a pas répondu', () => {
    const { rows } = render([candidate({ id: 1, artistFans: 2_000 }), candidate({ id: 2, artistFans: null, rank: null })]);

    expect(rows()[0].querySelector('[data-testid="candidate-fans-line"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-fans"]')).not.toBeNull();
    expect(rows()[1].querySelector('[data-testid="candidate-data-deezer"]')).toBeNull();
  });

  it('les écartés n\'ont pas de menu « ⋯ » : seul « Remettre » reste', () => {
    const { rows } = render([candidate({ id: 1, isDismissed: true })], [], true);

    expect(rows()[0].querySelector('[data-testid="candidate-more"]')).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-restore"]')).not.toBeNull();
  });

  it('passe les vidéos à la bande : la pastille YouTube de la ligne, aucune sans YouTube branché', () => {
    const c = candidate({ id: 7, rank: null, artistFans: null, youtubeVideoId: 'abc', youtubeState: 'found' });
    const on = render([c], [], false, { videosConfigured: true, videos: new Map([[7, videoDetail({ views: 3_482_117 })]]) });
    expect(on.el.querySelector('[data-testid="candidate-data-youtube"]')).not.toBeNull();

    TestBed.resetTestingModule();
    const off = render([c], [], false, { videosConfigured: false, videos: new Map([[7, videoDetail()]]) });
    expect(off.el.querySelector('[data-testid="candidate-data-youtube"]')).toBeNull();
    expect(off.el.querySelector('[data-testid="candidate-indicators"]')).toBeNull();
  });

  it('une carte lue sans bande ni pastille (aucune vidéo retenue) se déplie par son titre : un vrai bouton, aucune ligne de plus', () => {
    const c = candidate({ id: 7, rank: null, artistFans: null, youtubeVideoId: null, youtubeState: null });
    const { el, fixture } = render([c], [], false, { videosConfigured: true });
    const toggle = el.querySelector<HTMLButtonElement>('[data-testid="candidate-title-toggle"]')!;

    expect(toggle.tagName).toBe('BUTTON');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('[data-testid="candidate-pills-row"]')).toBeNull();
    toggle.click();
    fixture.detectChanges();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('[data-testid="candidate-youtube-panel"]')).not.toBeNull();
  });

  it('le titre n\'est pas un bouton quand la pastille YouTube existe déjà, ni sans détail à déplier', () => {
    const withBand = render([candidate({ id: 7, artistFoundPercent: 30, youtubeVideoId: 'abc', youtubeState: 'found' })], [], false, { videosConfigured: true });
    expect(withBand.el.querySelector('[data-testid="candidate-title-toggle"]')).toBeNull();

    TestBed.resetTestingModule();
    const noPill = render([candidate({ id: 7, rank: null, artistFans: null, artistFoundPercent: 30, youtubeVideoId: null, youtubeState: null })], [], false, { videosConfigured: false });
    expect(noPill.el.querySelector('[data-testid="candidate-title-toggle"]')).not.toBeNull();

    TestBed.resetTestingModule();
    const off = render([candidate({ id: 7, rank: null, artistFans: null, artistFoundPercent: null, playlistCount: null, proposalCount: 0 })], [], false, { videosConfigured: false });
    expect(off.el.querySelector('[data-testid="candidate-title-toggle"]')).toBeNull();
  });


  it('dit « reprise » ou « live » sous l\'artiste, et rien pour les autres', () => {
    const recording = { recordingId: 'abc', year: 2001, country: null, isCover: true, isLive: false };
    const { rows } = render([candidate({ id: 1, musicBrainz: recording }), candidate({ id: 2, musicBrainz: { ...recording, isCover: false } })]);

    expect(rows()[0].querySelector('[data-testid="candidate-recording-tags"]')!.textContent).toContain('admin.candidates.recording.cover');
    expect(rows()[1].querySelector('[data-testid="candidate-recording-tags"]')).toBeNull();
  });
});

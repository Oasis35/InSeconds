import { Subject } from 'rxjs';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { AudioPreviewPlayer, PREVIEW_AUDIO_FACTORY, PreviewAudio } from '../../../core/audio-preview/audio-preview.player';
import { AdminActionBar } from '../../data-access/admin-action-bar';
import { FakeCatalogueApi, candidate, fakeCatalogueApi, problem, provideCatalogueApiFake, videoDetail } from '../../data-access/testing/fake-catalogue-api';
import { Candidate } from '../../domain/candidates';
import { CANDIDATES_POLL_MS, CANDIDATES_VIDEOS_GRACE_POLLS, CandidatesStore } from '../../data-access/candidates.store';
import { CandidatesPage } from './candidates.page';
import { CandidateVideoDialogComponent } from './candidate-video-dialog/candidate-video-dialog.component';
import { CandidateArtistDialogComponent } from './candidate-artist-dialog/candidate-artist-dialog.component';
import { flushMicrotasks } from '../../../core/testing/settle';
import { ModalService } from '../../../ui/modal/modal.service';

class FakeAudio implements PreviewAudio {
  paused = true; currentTime = 0; duration = 30; onended = null;
  readonly play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  readonly pause = vi.fn(() => { this.paused = true; });
}

describe('CandidatesPage', () => {
  const list: Candidate[] = [
    candidate({ id: 1, deezerTrackId: 11, artist: 'Eminem', title: 'Lose Yourself', priority: 'A', rank: 900 }),
    candidate({ id: 2, deezerTrackId: 12, artist: 'Gazo', title: 'Drill FR', priority: 'B' }),
    candidate({ id: 3, deezerTrackId: 13, preview: 'missing' }),
    candidate({ id: 4, deezerTrackId: 14, isDismissed: true }),
  ];

  let api: FakeCatalogueApi;
  /** La fenêtre du lecteur n'est jamais ouverte pour de bon ici (aucune iframe YouTube dans les tests de la page) : le faux rend une fermeture que le test déclenche. */
  let modal: { open: ReturnType<typeof vi.fn>; closed: Subject<void>; close: ReturnType<typeof vi.fn> };

  async function render(overrides: Partial<FakeCatalogueApi> = {}) {
    api = fakeCatalogueApi({ listCandidates: vi.fn(async () => list), ...overrides });
    const closed = new Subject<void>();
    modal = { open: vi.fn(), closed, close: vi.fn(() => { closed.next(); closed.complete(); }) };
    modal.open.mockReturnValue({ closed, close: modal.close });
    TestBed.configureTestingModule({
      providers: [
        { provide: ModalService, useValue: { open: modal.open } },
        provideTranslateService(), provideRouter([]), provideCatalogueApiFake(api),
        { provide: PREVIEW_AUDIO_FACTORY, useValue: () => new FakeAudio() },
      ],
    });
    const fixture = TestBed.createComponent(CandidatesPage);
    // Sous des minuteurs simulés, ni whenStable ni flushMicrotasks ne finiraient : on avance le temps de 0.
    const settle = async () => {
      if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0);
      else { await fixture.whenStable(); await flushMicrotasks(); }
      fixture.detectChanges();
    };
    fixture.detectChanges();
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const q = <T extends HTMLElement>(testid: string) => el.querySelector<T>(`[data-testid="${testid}"]`)!;
    const rows = () => Array.from(el.querySelectorAll('[data-testid="candidate"]'));
    const select = async () => { q('candidates-select-toggle').click(); await settle(); };
    return { fixture, el, q, rows, settle, select, player: fixture.debugElement.injector.get(AudioPreviewPlayer), bar: TestBed.inject(AdminActionBar) };
  }

  it('montre les candidats à traiter, A d\'abord, et leur nombre', async () => {
    const { rows, q } = await render();

    expect(rows().map(r => r.textContent)).toEqual([expect.stringContaining('Lose Yourself'), expect.stringContaining('Drill FR'), expect.anything()]);
    expect(q('candidates-view-todo').textContent).toContain('admin.candidates.viewTodo');
    expect(q('candidates-add')).toBeNull();
  });

  it('ajoute la sélection cochée au pool depuis la barre contextuelle, puis le dit', async () => {
    const { rows, q, settle, bar, select } = await render();
    expect(bar.state()).toBeNull();
    await select();
    rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
    await settle();

    expect(bar.state()?.count).toBe(1);
    expect(bar.state()?.actions.map(a => [a.id, a.variant, a.disabled])).toEqual([['add', 'primary', false], ['vote', 'neutral', false], ['dismiss', 'neutral', false]]);
    bar.run('add');
    await settle();

    expect(api.addCandidates).toHaveBeenCalledWith([1]);
    expect(q('candidates-add-result')).not.toBeNull();
    expect(bar.state()).toBeNull();
  });

  describe('vote', () => {
    const voteList: Candidate[] = [
      ...list.slice(0, 3),
      candidate({ id: 5, deezerTrackId: 15, artist: 'Alizée', title: 'Moi... Lolita', inVote: true, votes: { yes: 1, no: 1, unknown: 0 } }),
    ];

    it('compte les morceaux au vote dans la pastille et filtre dessus', async () => {
      const { q, rows, settle } = await render({ listCandidates: vi.fn(async () => voteList) });
      expect(q('candidates-view-vote').textContent).toContain('admin.candidates.viewVote');
      expect(rows()).toHaveLength(4);

      q('candidates-view-vote').click();
      await settle();

      expect(rows()).toHaveLength(1);
      expect(rows()[0].textContent).toContain('Moi... Lolita');
      expect(rows()[0].querySelector('[data-testid="candidate-votes"]')).toBeNull();
    });

    it('soumet une ligne au vote par son bouton', async () => {
      const { rows, settle, q } = await render({ listCandidates: vi.fn(async () => voteList) });

      rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-vote"]')!.click();
      await settle();

      expect(api.submitCandidatesToVote).toHaveBeenCalledWith([1], true);
      expect(q('candidates-vote-result')).not.toBeNull();
    });

    it('met « Vote (N) » dans la barre de sélection, « Retirer (N) » dans la vue au vote', async () => {
      const { rows, q, settle, bar, select } = await render({ listCandidates: vi.fn(async () => voteList) });
      await select();
      rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
      await settle();

      expect(bar.state()?.actions.map(a => [a.id, a.labelParams?.['count']])).toEqual([['add', 1], ['vote', 1], ['dismiss', undefined]]);
      bar.run('vote');
      await settle();
      expect(api.submitCandidatesToVote).toHaveBeenCalledWith([1], true);

      // L'action groupée a tout traité : le mode sélection se referme.
      expect(q('candidates-select-toggle').getAttribute('aria-pressed')).toBe('false');

      q('candidates-view-vote').click();
      await settle();
      await select();
      rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
      await settle();
      expect(bar.state()?.actions.map(a => a.id)).toEqual(['add', 'withdraw', 'dismiss']);
      bar.run('withdraw');
      await settle();
      expect(api.submitCandidatesToVote).toHaveBeenLastCalledWith([5], false);
    });

    it('dit que rien n\'est au vote', async () => {
      const { q, settle } = await render();
      q('candidates-view-vote').click();
      await settle();

      expect(q('candidates-empty').textContent).toContain('admin.candidates.emptyVote');
    });
  });

  it('ne propose que « Remettre » dans la vue des écartés', async () => {
    const { q, settle, bar, select } = await render();
    q('candidates-view-dismissed').click();
    await settle();
    expect(bar.state()).toBeNull();

    await select();
    const check = () => (q('candidates-list') as HTMLElement).querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!;
    check().click();
    await settle();

    expect(bar.state()?.actions.map(a => a.id)).toEqual(['restore']);
  });

  it('écarte la sélection, et la remet depuis la vue des écartés', async () => {
    const { rows, q, settle, bar, select } = await render();
    await select();
    rows()[1].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
    await settle();
    bar.run('dismiss');
    await settle();
    expect(api.dismissCandidates).toHaveBeenCalledWith([2], true);

    q('candidates-view-dismissed').click();
    await settle();
    await select();
    rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
    await settle();
    bar.run('restore');
    await settle();
    expect(api.dismissCandidates).toHaveBeenLastCalledWith([4], false);
  });

  it('sortir de la sélection efface la barre', async () => {
    const { rows, settle, bar, select } = await render();
    await select();
    rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
    await settle();

    bar.state()!.clear();
    await settle();

    expect(bar.state()).toBeNull();
  });

  it('retire la barre quand la page est détruite', async () => {
    const { rows, settle, bar, fixture, select } = await render();
    await select();
    rows()[0].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
    await settle();

    fixture.destroy();

    expect(bar.state()).toBeNull();
  });

  it('écoute dans la ligne : elle s\'ouvre en carte, sans fenêtre, avec Ajouter et Écarter', async () => {
    const { rows, el, q, settle, player } = await render();

    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();

    expect(api.candidatePreviewUrl).toHaveBeenCalledWith(1);
    expect(player.key()).toBe('1');
    expect(player.url()).toBe('https://preview/candidate.mp3');
    expect(rows()[0].getAttribute('data-active')).toBe('true');
    expect(el.querySelector('[data-testid="candidate-progress"]')).toBeNull();
    expect(q('candidate-add')).not.toBeNull();
    expect(q('candidate-dismiss')).not.toBeNull();
  });

  it('un seul lecteur : écouter une autre ligne ferme la première', async () => {
    const { rows, el, settle, player } = await render();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();

    rows()[1].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();

    expect(player.key()).toBe('2');
    expect(rows()[0].getAttribute('data-active')).toBeNull();
    expect(rows()[1].getAttribute('data-active')).toBe('true');
  });

  it('dit quand l\'extrait est illisible et referme la ligne', async () => {
    const { rows, el, settle, player } = await render({ candidatePreviewUrl: vi.fn(() => Promise.reject(problem(502, 'catalogue.deezer_unavailable'))) });

    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();

    expect(player.key()).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-note"]')?.textContent).toContain('admin.candidates.listenFailed');
  });

  it('ajoute le candidat de la ligne ouverte sans toucher aux cases cochées, et coupe le son', async () => {
    const { rows, q, settle, player, select } = await render();
    await select();
    rows()[1].querySelector<HTMLInputElement>('[data-testid="candidate-check"]')!.click();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();

    q('candidate-add').click();
    await settle();

    expect(api.addCandidates).toHaveBeenCalledWith([1]);
    expect(player.key()).toBeNull();
    expect(q('candidates-add-result')).not.toBeNull();
  });

  it('ajoute un candidat directement depuis sa ligne, sans l\'avoir écouté', async () => {
    const { rows, settle, player } = await render();

    rows()[1].querySelector<HTMLButtonElement>('[data-testid="candidate-add"]')!.click();
    await settle();

    expect(api.addCandidates).toHaveBeenCalledWith([2]);
    expect(api.candidatePreviewUrl).not.toHaveBeenCalled();
    expect(player.key()).toBeNull();
  });

  it('écarte le candidat de la ligne ouverte, et le remet depuis les écartés', async () => {
    const { rows, q, settle } = await render();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();
    q('candidate-dismiss').click();
    await settle();
    expect(api.dismissCandidates).toHaveBeenCalledWith([1], true);

    q('candidates-view-dismissed').click();
    await settle();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();
    q('candidate-restore').click();
    await settle();
    expect(api.dismissCandidates).toHaveBeenLastCalledWith([4], false);
  });

  it('coupe le son quand la ligne ouverte quitte la liste (autre vue)', async () => {
    const { rows, q, settle, player } = await render();
    rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
    await settle();

    q('candidates-view-dismissed').click();
    await settle();

    expect(player.key()).toBeNull();
  });

  it('n\'a ni phrase d\'aide ni légende : un « ? » ouvre ce que disent les chiffres', async () => {
    const { q, settle } = await render();
    expect(q('candidates-legend')).toBeNull();
    expect(q('help-bubble')).toBeNull();

    q('help-toggle').click();
    await settle();

    expect(q('help-bubble').textContent).toContain('admin.candidates.figuresHelp.rank');
    expect(q('help-bubble').textContent).toContain('admin.candidates.figuresHelp.priority');
  });

  it('le mode sélection montre les cases et « Tout cocher » ; en sortir décoche tout', async () => {
    const { q, rows, settle, select, bar } = await render();
    expect(q('candidates-toggle-all')).toBeNull();

    await select();
    expect(q('candidates-select-toggle').getAttribute('aria-pressed')).toBe('true');
    q('candidates-toggle-all').click();
    await settle();
    expect(bar.state()?.count).toBe(2);

    await select();
    expect(bar.state()).toBeNull();
    expect(rows()[0].querySelector('[data-testid="candidate-check"]')).toBeNull();
  });

  it('n\'a plus de lien « Sources » : il est dans la barre de segments de la coque', async () => {
    const { q } = await render();

    expect(q('candidates-sources-link')).toBeNull();
  });

  it('garde les filtres repliés, avec leur nombre, jusqu\'au clic', async () => {
    const { q, settle } = await render();

    expect(q('candidates-filters')).toBeNull();
    expect(q('candidates-filters-toggle').getAttribute('aria-expanded')).toBe('false');

    q('candidates-filters-toggle').click();
    await settle();

    expect(q('candidates-filters')).not.toBeNull();
    expect(q('candidates-filters-toggle').getAttribute('aria-expanded')).toBe('true');
  });

  it('filtre par origine', async () => {
    const mixed = [
      candidate({ id: 1, deezerTrackId: 11, source: 'suggestion' }), candidate({ id: 2, deezerTrackId: 12, source: 'contributor' }),
      candidate({ id: 3, deezerTrackId: 13 }),
    ];
    const { rows, q, settle } = await render({ listCandidates: vi.fn(async () => mixed) });
    q('candidates-filters-toggle').click();
    await settle();

    q('candidates-source-suggestion').click();
    await settle();

    expect(rows()).toHaveLength(1);
    expect(q('candidates-filters-toggle').getAttribute('aria-label')).toBe('admin.candidates.filters');
    expect(q('candidates-filters-count').textContent!.trim()).toBe('1');

    q('candidates-source-all').click();
    await settle();

    expect(rows()).toHaveLength(3);
  });

  it('filtre par priorité', async () => {
    const { rows, q, settle } = await render();
    q('candidates-filters-toggle').click();
    await settle();
    const select = q<HTMLSelectElement>('candidates-filter-priority');

    select.value = 'B';
    select.dispatchEvent(new Event('change'));
    await settle();

    expect(rows()).toHaveLength(1);
  });

  it('dit que le sas est vide', async () => {
    const { q } = await render({ listCandidates: vi.fn(async () => []) });

    expect(q('candidates-empty')).not.toBeNull();
  });

  it('passe les vidéos du store à la liste : les chiffres YouTube', async () => {
    const withClip = candidate({ id: 1, deezerTrackId: 11, youtubeVideoId: 'abc', youtubeState: 'found' });
    const { q } = await render({
      listCandidates: vi.fn(async () => [withClip]),
      listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [{ candidateId: 1, video: videoDetail({ views: 3_482_117 }) }] })),
    });

    expect(q('candidate-data-youtube')!.textContent!.replace(/\s/g, ' ')).toContain('3,48 M');
  });

  it('un clip dont le détail tarde : barre de chargement tant que des relectures restent, "indisponible" seulement ensuite', async () => {
    vi.useFakeTimers();
    try {
      const withClip = candidate({ id: 1, deezerTrackId: 11, youtubeVideoId: 'abc', youtubeState: 'found' });
      const { q, fixture } = await render({
        listCandidates: vi.fn(async () => [withClip]),
        listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [] })),
      });
      await vi.advanceTimersByTimeAsync(0);
      fixture.detectChanges();
      expect(q('candidate-youtube-loading')).not.toBeNull();
      expect(q('candidate-youtube-gone')).toBeNull();

      await vi.advanceTimersByTimeAsync(CANDIDATES_POLL_MS * (CANDIDATES_VIDEOS_GRACE_POLLS + 10));
      fixture.detectChanges();
      expect(q('candidate-youtube-gone')).not.toBeNull();
      expect(q('candidate-youtube-loading')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  describe('bloc YouTube du panneau', () => {
    const withClip = candidate({ id: 1, deezerTrackId: 11, youtubeVideoId: 'abc', youtubeState: 'found' });
    const clipApi = (overrides: Partial<FakeCatalogueApi> = {}): Partial<FakeCatalogueApi> => ({
      listCandidates: vi.fn(async () => [withClip]),
      listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [{ candidateId: 1, video: videoDetail({ title: 'Actuelle' }) }] })),
      ...overrides,
    });

    async function openChange(overrides: Partial<FakeCatalogueApi> = {}) {
      const page = await render(clipApi(overrides));
      page.q('candidate-title-toggle').click();
      await page.settle();
      page.q('candidate-youtube-change').click();
      await page.settle();
      return page;
    }

    async function paste(page: Awaited<ReturnType<typeof render>>, text: string) {
      const field = page.q<HTMLInputElement>('candidate-youtube-field');
      field.value = text;
      field.dispatchEvent(new Event('input'));
      await page.settle();
      page.q('candidate-youtube-verify').click();
      await page.settle();
    }

    it('montre le bloc dans le panneau déplié', async () => {
      const { q, settle } = await render(clipApi());
      q('candidate-title-toggle').click();
      await settle();

      expect(q('candidate-youtube-panel')).not.toBeNull();
      expect(q('candidate-youtube-title').textContent).toContain('Actuelle');
    });

    it('« Voir la vidéo » ouvre la fenêtre du lecteur avec la vidéo du candidat, par ModalService', async () => {
      const page = await render(clipApi());
      page.q('candidate-title-toggle').click();
      await page.settle();

      page.q('candidate-youtube-watch').click();

      expect(modal.open).toHaveBeenCalledTimes(1);
      const [component, options] = modal.open.mock.calls[0];
      expect(component).toBe(CandidateVideoDialogComponent);
      expect(options.data.video.videoId).toBe('dQw4w9WgXcQ');
      expect(options.injector).toBeDefined();
      expect(options.maxWidth).toBe('42rem');
      // Téléphone : ouverte collée en haut (styles.scss, scoped à cette classe) ; aucune autre modale ne la porte.
      expect(options.panelClass).toBe('app-video-dialog-panel');
    });

    it('la fenêtre déjà ouverte n\'est pas doublée ; fermée, elle peut se rouvrir', async () => {
      const page = await render(clipApi());
      page.q('candidate-title-toggle').click();
      await page.settle();
      page.q('candidate-youtube-watch').click();
      page.q('candidate-youtube-watch').click();
      expect(modal.open).toHaveBeenCalledTimes(1);

      modal.closed.next();
      modal.open.mockReturnValue({ closed: new Subject<void>(), close: vi.fn() });
      page.q('candidate-youtube-watch').click();

      expect(modal.open).toHaveBeenCalledTimes(2);
    });

    it('ouvrir la fenêtre coupe d\'abord l\'extrait Deezer : la ligne repasse de ❚❚ à ▶', async () => {
      const page = await render(clipApi());
      page.rows()[0].querySelector<HTMLButtonElement>('[data-testid="candidate-listen"]')!.click();
      await page.settle();
      expect(page.player.key()).toBe('1');
      page.q('candidate-title-toggle').click();
      await page.settle();
      let keyAtOpen: string | null | undefined;
      modal.open.mockImplementation(() => { keyAtOpen = page.player.key(); return { closed: modal.closed, close: modal.close }; });

      page.q('candidate-youtube-watch').click();
      await page.settle();

      // Coupé AVANT l'appel d'ouverture, pas seulement après.
      expect(keyAtOpen).toBeNull();
      expect(page.player.key()).toBeNull();
      expect(page.rows()[0].getAttribute('data-active')).toBeNull();
    });

    it('une vidéo non embarquable n\'ouvre jamais la fenêtre, même appelée par la page', async () => {
      const page = await render(clipApi({
        listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [{ candidateId: 1, video: videoDetail({ embeddable: false }) }] })),
      }));
      const store = page.fixture.debugElement.injector.get(CandidatesStore);
      // Le détail est bien là (sinon le refus viendrait de son absence) : c'est le drapeau qui refuse.
      expect(store.videoDetails().get(1)?.embeddable).toBe(false);
      const watch = (page.fixture.componentInstance as unknown as { watchVideo(id: number): void }).watchVideo.bind(page.fixture.componentInstance);
      watch(1);
      watch(99);

      expect(modal.open).not.toHaveBeenCalled();
    });

    it('« Vérifier » appelle l\'aperçu du store et rend la vidéo du lien, sans rien enregistrer', async () => {
      const page = await openChange({ previewVideo: vi.fn(async () => ({ ok: true as const, value: videoDetail({ title: 'Collée' }) })) });

      await paste(page, 'youtu.be/xyz');

      expect(api.previewVideo).toHaveBeenCalledWith('youtu.be/xyz');
      expect(page.q('candidate-youtube-preview-title').textContent).toContain('Collée');
      expect(api.setVideo).not.toHaveBeenCalled();
    });

    it.each([
      ['invalidLink', 'errors.catalogue.youtube_invalid_link'],
      ['notFound', 'errors.catalogue.youtube_video_not_found'],
      ['unavailable', 'errors.catalogue.youtube_unavailable'],
      ['quotaExceeded', 'errors.catalogue.youtube_quota_exceeded'],
    ] as const)('un refus « %s » est dit sous le champ', async (refusal, key) => {
      const page = await openChange({ previewVideo: vi.fn(async () => ({ ok: false as const, refusal })) });

      await paste(page, 'deezer.com/track/1');

      expect(page.q('candidate-youtube-error').textContent).toContain(key);
      expect(page.q('candidate-youtube-confirm')).toBeNull();
    });

    it('une erreur d\'API est dite par la table des codes', async () => {
      const page = await openChange({ previewVideo: vi.fn(async () => { throw problem(502, 'catalogue.youtube_unavailable'); }) });

      await paste(page, 'youtu.be/xyz');

      expect(page.q('candidate-youtube-error').textContent).toContain('errors.catalogue.youtube_unavailable');
    });

    it('« C\'est le bon » enregistre, referme le champ, et le store relit', async () => {
      const page = await openChange();
      await paste(page, 'youtu.be/xyz');
      const reads = vi.mocked(api.listVideos).mock.calls.length;

      page.q('candidate-youtube-confirm').click();
      await page.settle();

      expect(api.setVideo).toHaveBeenCalledWith(1, 'youtu.be/xyz');
      expect(page.q('candidate-youtube-field')).toBeNull();
      expect(vi.mocked(api.listVideos).mock.calls.length).toBeGreaterThan(reads);
    });

    it('une erreur d\'API à l\'enregistrement (coupure, 500) garde l\'aperçu, comme un refus passager', async () => {
      const page = await openChange({ setVideo: vi.fn(async () => { throw problem(500, 'common.unexpected'); }) });
      await paste(page, 'youtu.be/xyz');

      page.q('candidate-youtube-confirm').click();
      await page.settle();

      expect(page.q('candidate-youtube-error')).not.toBeNull();
      expect(page.q('candidate-youtube-preview')).not.toBeNull();
      expect(page.q('candidate-youtube-confirm')).not.toBeNull();
    });

    it.each(['preview', 'save'] as const)('« non configuré » à %s ferme l\'étape et relit les vidéos : le bloc YouTube disparaît', async step => {
      let reads = 0;
      const notConfigured = { ok: false as const, refusal: 'notConfigured' as const };
      const page = await openChange({
        listVideos: vi.fn(async () => (reads++ === 0
          ? { configured: true, unavailable: false, items: [{ candidateId: 1, video: videoDetail() }] }
          : { configured: false, unavailable: false, items: [] })),
        previewVideo: vi.fn(async () => (step === 'preview' ? notConfigured : { ok: true as const, value: videoDetail() })),
        setVideo: vi.fn(async () => notConfigured),
      });
      const readsBefore = vi.mocked(api.listVideos).mock.calls.length;
      await paste(page, 'youtu.be/xyz');
      if (step === 'save') {
        page.q('candidate-youtube-confirm').click();
        await page.settle();
      }

      expect(vi.mocked(api.listVideos).mock.calls.length).toBeGreaterThan(readsBefore);
      expect(page.q('candidate-youtube-panel')).toBeNull();
      expect(page.q('candidate-youtube-error')).toBeNull();
    });

    describe('un appel en retard ne touche pas une étape plus récente', () => {
      /** Une promesse qu'on libère à la main, pour garder un appel « en vol ». */
      function gate<T>() {
        let release!: (value: T) => void;
        const promise = new Promise<T>(resolve => { release = resolve; });
        return { promise, release };
      }

      const toggleRow = async (page: Awaited<ReturnType<typeof render>>) => { page.q('candidate-title-toggle').click(); await page.settle(); };
      const openField = async (page: Awaited<ReturnType<typeof render>>) => {
        page.q('candidate-youtube-change').click();
        await page.settle();
        const field = page.q<HTMLInputElement>('candidate-youtube-field');
        field.value = 'youtu.be/xyz';
        field.dispatchEvent(new Event('input'));
        await page.settle();
      };

      it('un ancien enregistrement réussi ne referme pas le nouveau panneau, dont l\'enregistrement attend encore', async () => {
        const first = gate<{ ok: true; value: ReturnType<typeof videoDetail> }>();
        const second = gate<{ ok: true; value: ReturnType<typeof videoDetail> }>();
        const setVideo = vi.fn<(id: number, value: string) => Promise<{ ok: true; value: ReturnType<typeof videoDetail> }>>()
          .mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const page = await render(clipApi({ setVideo }));
        await toggleRow(page);
        await openField(page);
        page.q('candidate-youtube-verify').click();
        await page.settle();
        page.q('candidate-youtube-confirm').click();
        await page.settle();

        await toggleRow(page);
        await toggleRow(page);
        await openField(page);
        page.q('candidate-youtube-verify').click();
        await page.settle();
        page.q('candidate-youtube-confirm').click();
        await page.settle();
        expect(setVideo).toHaveBeenCalledTimes(2);

        first.release({ ok: true, value: videoDetail() });
        await page.settle();
        expect(page.q('candidate-youtube-field')).not.toBeNull();
        expect(page.q('candidate-youtube-confirm').textContent).toContain('admin.candidates.youtube.working');

        second.release({ ok: true, value: videoDetail() });
        await page.settle();
        expect(page.q('candidate-youtube-field')).toBeNull();
      });

      it('un ancien aperçu ne remplace pas le nouveau', async () => {
        const first = gate<{ ok: true; value: ReturnType<typeof videoDetail> }>();
        const second = gate<{ ok: true; value: ReturnType<typeof videoDetail> }>();
        const previewVideo = vi.fn<(value: string) => Promise<{ ok: true; value: ReturnType<typeof videoDetail> }>>()
          .mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const page = await render(clipApi({ previewVideo }));
        await toggleRow(page);
        await openField(page);
        page.q('candidate-youtube-verify').click();
        await page.settle();

        await toggleRow(page);
        await toggleRow(page);
        await openField(page);
        page.q('candidate-youtube-verify').click();
        await page.settle();

        first.release({ ok: true, value: videoDetail({ title: 'Ancien' }) });
        await page.settle();
        expect(page.q('candidate-youtube-preview')).toBeNull();
        expect(page.q('candidate-youtube-verify').textContent).toContain('admin.candidates.youtube.working');

        second.release({ ok: true, value: videoDetail({ title: 'Nouveau' }) });
        await page.settle();
        expect(page.q('candidate-youtube-preview-title').textContent).toContain('Nouveau');
      });

      it('un ancien retrait en erreur n\'efface pas l\'étape du nouveau retrait', async () => {
        const first = gate<void>();
        const second = gate<void>();
        const removeVideo = vi.fn<(id: number) => Promise<void>>().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
        const page = await render(clipApi({ removeVideo }));
        await toggleRow(page);
        page.q('candidate-youtube-remove').click();
        await page.settle();

        await toggleRow(page);
        await toggleRow(page);
        page.q('candidate-youtube-remove').click();
        await page.settle();
        expect(removeVideo).toHaveBeenCalledTimes(2);

        first.promise.catch(() => undefined);
        await page.settle();
        expect(page.q('candidate-youtube-remove').textContent).toContain('admin.candidates.youtube.working');
        first.release();
        await page.settle();

        expect(page.q('candidate-youtube-remove').textContent).toContain('admin.candidates.youtube.working');
        second.release();
        await page.settle();
        expect(page.q('candidate-youtube-remove').textContent).not.toContain('admin.candidates.youtube.working');
      });
    });

    it('un refus à l\'enregistrement reste sous le champ', async () => {
      const page = await openChange({ setVideo: vi.fn(async () => ({ ok: false as const, refusal: 'notFound' as const })) });
      await paste(page, 'youtu.be/xyz');

      page.q('candidate-youtube-confirm').click();
      await page.settle();

      expect(page.q('candidate-youtube-field')).not.toBeNull();
      expect(page.q('candidate-youtube-error').textContent).toContain('errors.catalogue.youtube_video_not_found');
      expect(page.q('candidate-youtube-confirm')).toBeNull();
    });

    it.each(['unavailable', 'quotaExceeded'] as const)('un refus passager « %s » à l\'enregistrement garde l\'aperçu et « C\'est le bon »', async refusal => {
      const page = await openChange({ setVideo: vi.fn(async () => ({ ok: false as const, refusal })) });
      await paste(page, 'youtu.be/xyz');

      page.q('candidate-youtube-confirm').click();
      await page.settle();

      expect(page.q('candidate-youtube-error')).not.toBeNull();
      expect(page.q('candidate-youtube-preview')).not.toBeNull();
      expect(page.q('candidate-youtube-confirm')).not.toBeNull();
    });

    it('replier la ligne oublie l\'erreur : rouverte, le panneau n\'a plus l\'ancienne phrase', async () => {
      const page = await render(clipApi({ removeVideo: vi.fn(async () => { throw problem(500, 'common.unexpected'); }) }));
      page.q('candidate-title-toggle').click();
      await page.settle();
      page.q('candidate-youtube-remove').click();
      await page.settle();
      expect(page.q('candidate-youtube-error')).not.toBeNull();

      page.q('candidate-title-toggle').click();
      await page.settle();
      page.q('candidate-title-toggle').click();
      await page.settle();

      expect(page.q('candidate-youtube-panel')).not.toBeNull();
      expect(page.q('candidate-youtube-error')).toBeNull();
    });

    it('deux lignes ne se gênent pas : l\'enregistrement de l\'une ne referme pas le champ de l\'autre et son « En cours » reste', async () => {
      let release: (() => void) | undefined;
      const gate = new Promise<void>(resolve => { release = resolve; });
      const two = [
        candidate({ id: 1, deezerTrackId: 11, youtubeVideoId: 'a', youtubeState: 'found' }),
        candidate({ id: 2, deezerTrackId: 12, youtubeVideoId: 'b', youtubeState: 'found' }),
      ];
      const page = await render({
        listCandidates: vi.fn(async () => two),
        listVideos: vi.fn(async () => ({ configured: true, unavailable: false, items: [{ candidateId: 1, video: videoDetail() }, { candidateId: 2, video: videoDetail() }] })),
        setVideo: vi.fn(async (id: number) => { if (id === 1) await gate; return { ok: true as const, value: videoDetail() }; }),
      });
      const rowOf = (n: number) => page.rows()[n] as HTMLElement;
      const inRow = (n: number, id: string) => rowOf(n).querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      for (const n of [0, 1]) { inRow(n, 'candidate-title-toggle').click(); await page.settle(); }
      inRow(0, 'candidate-youtube-change').click();
      await page.settle();
      const field = inRow(0, 'candidate-youtube-field') as HTMLInputElement;
      field.value = 'youtu.be/aaa';
      field.dispatchEvent(new Event('input'));
      await page.settle();
      inRow(0, 'candidate-youtube-verify').click();
      await page.settle();
      inRow(0, 'candidate-youtube-confirm').click();
      await page.settle();

      inRow(1, 'candidate-youtube-change').click();
      await page.settle();
      expect(inRow(0, 'candidate-youtube-confirm').textContent).toContain('admin.candidates.youtube.working');
      release!();
      await page.settle();

      expect(rowOf(0).querySelector('[data-testid="candidate-youtube-field"]')).toBeNull();
      expect(inRow(1, 'candidate-youtube-field')).not.toBeNull();
    });

    it('« Annuler » ne rappelle rien', async () => {
      const page = await openChange();

      page.q('candidate-youtube-cancel').click();
      await page.settle();

      expect(api.previewVideo).not.toHaveBeenCalled();
      expect(api.setVideo).not.toHaveBeenCalled();
      expect(page.q('candidate-youtube-field')).toBeNull();
    });

    it('« Retirer la vidéo » appelle le store, qui relit', async () => {
      const page = await render(clipApi());
      page.q('candidate-title-toggle').click();
      await page.settle();
      const reads = vi.mocked(api.listVideos).mock.calls.length;

      page.q('candidate-youtube-remove').click();
      await page.settle();

      expect(api.removeVideo).toHaveBeenCalledWith(1);
      expect(vi.mocked(api.listVideos).mock.calls.length).toBeGreaterThan(reads);
    });

    it('une erreur au retrait est dite dans le bloc', async () => {
      const page = await render(clipApi({ removeVideo: vi.fn(async () => { throw problem(500, 'common.unexpected'); }) }));
      page.q('candidate-title-toggle').click();
      await page.settle();

      page.q('candidate-youtube-remove').click();
      await page.settle();

      expect(page.q('candidate-youtube-error')).not.toBeNull();
    });
  });

  describe('comparer avec l\'artiste', () => {
    const similar = [candidate({ id: 1, deezerTrackId: 11, artist: 'Stromae', title: 'Papaoutai', similar: { title: 'Papaoutai (Radio)', inSas: false } })];
    const tracks = [{ id: 40, deezerTrackId: 400, artist: 'Stromae', title: 'Papaoutai', releaseYear: 2013, match: 'title' as const, inSas: false, usageCount: 0, lastUsedDate: null }];
    const api_ = () => ({ listCandidates: vi.fn(async () => similar), candidateArtistTracks: vi.fn(async () => tracks) });

    it('le bandeau ouvre la fenêtre, lit la liste, puis fait l\'action rendue à la fermeture', async () => {
      const page = await render(api_());
      const closed = new Subject<string>();
      const openSheet = vi.fn(() => ({ closed, close: vi.fn() }));
      Object.assign(TestBed.inject(ModalService), { openSheet });

      page.q('candidate-compare').click();
      await page.settle();

      expect(openSheet).toHaveBeenCalledWith(CandidateArtistDialogComponent, expect.objectContaining({ data: { candidateId: 1 }, closeOnBack: true }));
      expect(api.candidateArtistTracks).toHaveBeenCalledWith(1);
      closed.next('dismiss');
      await page.settle();
      expect(api.dismissCandidates).toHaveBeenCalledWith([1], true);
    });

    it('l\'écoute d\'un morceau de l\'artiste ne marque aucune ligne et s\'arrête quand on replie', async () => {
      const page = await render({ ...api_(), findPreviewUrl: vi.fn(async () => 'https://cdn/extrait.mp3') });
      page.q('candidate-title-toggle').click();
      await page.settle();

      page.q('artist-track-listen').click();
      await page.settle();
      expect(page.player.key()).toBe('artist:t40');
      expect(page.player.playing()).toBe(true);

      page.q('candidate-title-toggle').click();
      await page.settle();
      expect(page.player.key()).toBeNull();
    });

    it('coupe l\'écoute d\'un morceau de l\'artiste quand sa ligne quitte la vue', async () => {
      const page = await render({ ...api_(), findPreviewUrl: vi.fn(async () => 'https://cdn/extrait.mp3') });
      page.q('candidate-title-toggle').click();
      await page.settle();
      page.q('artist-track-listen').click();
      await page.settle();

      page.q('candidates-view-dismissed').click();
      await page.settle();

      expect(page.player.key()).toBeNull();
    });

    it('dit l\'extrait introuvable d\'un morceau de la liste', async () => {
      const page = await render({ ...api_(), findPreviewUrl: vi.fn(async () => null) });
      page.q('candidate-title-toggle').click();
      await page.settle();

      page.q('artist-track-listen').click();
      await page.settle();

      expect(page.q('artist-tracks').textContent).toContain('admin.candidates.listenFailed');
    });
  });
});

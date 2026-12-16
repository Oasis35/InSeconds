import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { SessionLoader } from '../../../account/data-access/session-loader';
import { flushMicrotasks } from '../../../core/testing/settle';
import { AnswerSearchPort } from '../../../gameplay/data-access/answer-search.port';
import { FakeAudioPort, provideFakeAudio } from '../../../gameplay/data-access/testing/fake-audio.port';
import { FakeWaveformPort, provideFakeWaveform } from '../../../gameplay/data-access/testing/fake-waveform.port';
import { FakePlaylistPlayApi, PLAY_ANSWER, PLAY_CHALLENGE, PLAY_STARTED, provideFakePlaylistPlayApi } from '../../data-access/testing/fake-playlist-play-api';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { ModalService } from '../../../ui/modal/modal.service';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { PlayPage } from './play.page';

describe('PlayPage', () => {
  let api: FakePlaylistPlayApi;

  async function render() {
    api = new FakePlaylistPlayApi();
    return { api, ...(await mount()) };
  }

  async function mount(state?: Record<string, unknown>, preloaded?: unknown) {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ code: 'ABCD2345' })), snapshot: { data: { autoStart: preloaded ?? null } } } }, provideFakePlaylistPlayApi(api), provideFakePlaylistsApi(new FakePlaylistsApi()), provideFakeAudio(new FakeAudioPort()), provideFakeWaveform(new FakeWaveformPort()),
        { provide: AnswerSearchPort, useValue: { search: () => Promise.resolve([]) } },
        { provide: SessionLoader, useValue: { ensureGuest: () => Promise.resolve() } },
      ],
    });
    if (state) vi.spyOn(TestBed.inject(Router), 'getCurrentNavigation').mockReturnValue({ extras: { state } } as never);
    const fixture = TestBed.createComponent(PlayPage);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    await settle();
    return { fixture, el, settle };
  }

  const q = (el: HTMLElement, testid: string) => el.querySelector<HTMLElement>(`[data-testid="${testid}"]`);

  it('l\'arrivée montre le défi et « Jouer », sans avoir créé de partie', async () => {
    const { el } = await render();

    expect(q(el, 'play-title')?.textContent?.trim()).toBe('Road trip été 2019');
    expect(q(el, 'play-how')?.getAttribute('href')).toBe('/how-it-works');
    expect(q(el, 'play-start')).not.toBeNull();
    expect(api.calls).toEqual(['view:ABCD2345']);
  });

  it('l\'arrivée pose la question, une pastille « ? » par morceau et les points à prendre', async () => {
    const { el, settle } = await render();
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('fr', { playlists: { play: { stake: '{{ points }} points' } } });
    translate.use('fr');
    await settle();

    expect(q(el, 'play-question')?.textContent?.trim()).toBe('playlists.play.question');
    expect(el.querySelectorAll('[data-testid="play-pips"] li')).toHaveLength(3);
    expect(q(el, 'play-pips')?.getAttribute('aria-label')).toBe('playlists.play.tracks');
    // 3 morceaux au meilleur palier du barème (1 000 points) : 3 000 points à prendre.
    expect(q(el, 'play-stake')?.textContent).toMatch(/3.000/);
  });

  it('l\'arrivée dit le score à battre du créateur quand il en a un', async () => {
    api = new FakePlaylistPlayApi();
    api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, creatorScore: 4100 } };
    const { el } = await mount();

    expect(q(el, 'play-to-beat')?.textContent?.replace(/\D/g, '')).toBe('4100');
  });

  it('l\'arrivée est signée du pseudo du créateur (« Défi lancé par Léa »)', async () => {
    api = new FakePlaylistPlayApi();
    api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, creatorPseudo: 'Léa' } };
    const { el } = await mount();

    expect(q(el, 'play-label')?.textContent?.trim()).toBe('playlists.play.labelBy');
  });

  it('l\'arrivée d\'un membre du groupe dit qui le défie et combien ont joué', async () => {
    api = new FakePlaylistPlayApi();
    api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, creatorPseudo: 'Léa', groupChallenge: { groupName: 'Les Bleus', memberCount: 5, playedCount: 2, ranking: null } } };
    const { el } = await mount();

    expect(q(el, 'play-label')?.textContent?.trim()).toBe('playlists.play.labelGroup');
    expect(q(el, 'play-group')?.textContent).toContain('playlists.play.groupProgress');
  });

  it('l\'arrivée d\'un autre spectateur ne montre aucune trace de groupe', async () => {
    const { el } = await render();

    expect(q(el, 'play-group')).toBeNull();
  });

  it('l\'arrivée sans pseudo de créateur garde la formule neutre', async () => {
    const { el } = await render();

    expect(q(el, 'play-label')?.textContent?.trim()).toBe('playlists.play.label');
  });

  it('l\'arrivée ne dit pas de score à battre tant que le créateur n\'a pas fini', async () => {
    const { el } = await render();

    expect(q(el, 'play-to-beat')).toBeNull();
  });

  it('« Jouer » ouvre la manche sous l\'en-tête « Blind test maison », sans le graphique des autres joueurs', async () => {
    const { el, settle } = await render();

    q(el, 'play-start')!.click();
    await settle();

    expect(q(el, 'play-header-count')?.textContent?.trim()).toBe('1 / 3');
    expect(q(el, 'play-arrival')).toBeNull();
    // « Abandonner » : à côté de « Passer », avec une confirmation avant de clore la partie.
    expect(q(el, 'round-abandon')?.tagName).toBe('BUTTON');
    expect(el.querySelector('app-track-round')).not.toBeNull();
  });

  it('« Abandonner » confirmé clôt la partie et montre la fin ; refusé, la manche continue', async () => {
    const { el, api, settle } = await render();
    q(el, 'play-start')!.click();
    await settle();

    const modal = TestBed.inject(ModalService);
    const confirm = vi.spyOn(modal, 'confirm').mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    q(el, 'round-abandon')!.click();
    await settle();
    expect(api.calls.some(c => c.startsWith('abandon:'))).toBe(false);
    expect(el.querySelector('app-track-round')).not.toBeNull();

    q(el, 'round-abandon')!.click();
    await settle();
    expect(confirm).toHaveBeenCalledTimes(2);
    expect(api.calls.some(c => c.startsWith('abandon:'))).toBe(true);
    expect(q(el, 'play-ended')).not.toBeNull();
  });

  it('arrivé par le ▶ de « Tes playlists », le jeu part sans cliquer sur « Jouer »', async () => {
    api = new FakePlaylistPlayApi();
    const { el } = await mount({ autoStart: true });

    expect(q(el, 'play-arrival')).toBeNull();
    expect(q(el, 'play-header-count')?.textContent?.trim()).toBe('1 / 3');
  });

  it('défi et partie déjà lus par la route : la manche s\'ouvre sans lire ni démarrer, donc sans écran intermédiaire', async () => {
    api = new FakePlaylistPlayApi();
    const { el } = await mount({ autoStart: true }, { challenge: PLAY_CHALLENGE, play: PLAY_STARTED });

    expect(q(el, 'play-header-count')?.textContent?.trim()).toBe('1 / 3');
    expect(q(el, 'play-arrival')).toBeNull();
    expect(api.calls.filter(call => call.startsWith('view:') || call.startsWith('start:'))).toEqual([]);
  });

  it('un lien ouvert sans ▶ garde l\'écran d\'arrivée', async () => {
    api = new FakePlaylistPlayApi();
    const { el } = await mount({});

    expect(q(el, 'play-start')).not.toBeNull();
  });

  it('un lien introuvable se dit dans la page', async () => {
    api = new FakePlaylistPlayApi();
    api.view = { kind: 'not_found' };
    const { el } = await mount();

    expect(q(el, 'play-not-found')).not.toBeNull();
    expect(q(el, 'play-start')).toBeNull();
  });

  it('Deezer indisponible se dit sous « Jouer », qui reste disponible', async () => {
    const { el, settle } = await render();
    api.start = { kind: 'deezer_unavailable' };

    q(el, 'play-start')!.click();
    await settle();

    expect(q(el, 'play-start-error')?.textContent?.trim()).toBe('errors.playlists.deezer_unavailable');
    expect(q(el, 'play-start')).not.toBeNull();
  });

  it('une partie déjà finie rend la fin avec le total', async () => {
    const { el, settle } = await render();
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2), PLAY_ANSWER(3)] } };

    q(el, 'play-start')!.click();
    await settle();

    expect(q(el, 'play-total')?.textContent?.replace(/\D/g, '')).toBe('2550');
  });

  it('la fin montre le résultat, une barre par morceau et le détail ouvert, sans « Tirer 5 autres » pour un ami', async () => {
    const { el, settle } = await render();
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2), PLAY_ANSWER(3)] } };

    q(el, 'play-start')!.click();
    await settle();

    expect(q(el, 'play-verdict')?.textContent?.trim()).toBe('gameplay.result.verdict.almostPerfect');
    expect(el.querySelectorAll('[data-testid="play-bar"]')).toHaveLength(3);
    expect(q(el, 'play-detail')).not.toBeNull();
    expect(q(el, 'play-highlight')?.textContent).toContain('Daft Punk');
    expect(q(el, 'play-redraw')).toBeNull();
  });

  it('le créateur a « Tirer 5 autres » sur la fin', async () => {
    const { el, settle } = await render();
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2), PLAY_ANSWER(3)], canRedraw: true } };

    q(el, 'play-start')!.click();
    await settle();

    expect(q(el, 'play-redraw')).not.toBeNull();
  });
  it('le créateur avec plusieurs groupes choisit dans la feuille, et le défi part sur le groupe choisi', async () => {
    const { el, settle } = await render();
    const playlists = TestBed.inject(PlaylistsApi) as unknown as FakePlaylistsApi;
    playlists.groupsOutcome = [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }, { groupId: 8, name: 'Famille', busy: false, proposed: false }];
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2), PLAY_ANSWER(3)], canRedraw: true } };
    q(el, 'play-start')!.click();
    await settle();
    vi.spyOn(TestBed.inject(ModalService), 'openSheet').mockReturnValue({ closed: of(8) } as never);

    q(el, 'play-group-pick')!.click();
    await settle();

    expect(playlists.calls).toContain('challengeGroup:ABCD2345:8');
  });

  it('une feuille fermée sans choix ne lance aucun défi', async () => {
    const { el, settle } = await render();
    const playlists = TestBed.inject(PlaylistsApi) as unknown as FakePlaylistsApi;
    playlists.groupsOutcome = [{ groupId: 7, name: 'Les Bleus', busy: false, proposed: false }, { groupId: 8, name: 'Famille', busy: false, proposed: false }];
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2), PLAY_ANSWER(3)], canRedraw: true } };
    q(el, 'play-start')!.click();
    await settle();
    vi.spyOn(TestBed.inject(ModalService), 'openSheet').mockReturnValue({ closed: of(undefined) } as never);

    q(el, 'play-group-pick')!.click();
    await settle();

    expect(playlists.calls.some(c => c.startsWith('challengeGroup:'))).toBe(false);
  });
});

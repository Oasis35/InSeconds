import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { flushMicrotasks } from '../../../core/testing/settle';
import { AnswerSearchPort } from '../../../gameplay/data-access/answer-search.port';
import { FakeAudioPort, provideFakeAudio } from '../../../gameplay/data-access/testing/fake-audio.port';
import { FakeWaveformPort, provideFakeWaveform } from '../../../gameplay/data-access/testing/fake-waveform.port';
import { FakeLiveApi, LIVE_ABOARD, LIVE_ANSWERED, LIVE_BOARD, LIVE_PARKED, LIVE_PLAYING, ok, players, provideFakeLiveApi } from '../../data-access/testing/fake-live-api';
import { LiveState } from '../../domain/live-state';
import { LivePage } from './live.page';

describe('LivePage', () => {
  let api: FakeLiveApi;

  async function render(boarded?: LiveState, best: number | null = null, wide = false) {
    api = new FakeLiveApi();
    api.best = best;
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(), provideRouter([]), provideFakeLiveApi(api), provideFakeAudio(new FakeAudioPort()), provideFakeWaveform(new FakeWaveformPort()),
        { provide: WIDE_SCREEN, useValue: signal(wide) },
        { provide: AnswerSearchPort, useValue: { search: () => Promise.resolve([]) } },
      ],
    });
    const fixture = TestBed.createComponent(LivePage);
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    await settle();
    if (boarded) {
      api.boarded = ok(boarded);
      el.querySelector<HTMLButtonElement>('[data-testid="live-board-button"]')!.click();
      await settle();
    }
    return { el, settle, q: (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`) };
  }

  it('à quai : « Monter », la barre du bas reste', async () => {
    const { q } = await render();
    expect(q('live-board')).not.toBeNull();
    expect(q('live-board-button')?.textContent?.trim()).toBe('live.board');
    expect(TestBed.inject(ShellChromeStore).immersive()).toBe(false);
  });

  it('avant de rejoindre : qui joue, et dans combien de temps part le prochain morceau', async () => {
    const { q, settle } = await render();
    api.current = ok({ ...LIVE_PLAYING, aboard: false, riders: players('Léa*', 'Tom'), stop: { ...LIVE_PLAYING.stop!, playing: false } });
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(q('live-departure')?.textContent).toContain('live.inProgress');
    expect(q('live-riders')?.textContent).toContain('live.riders.playingOne');
    expect(q('live-avatars')?.children).toHaveLength(2);
    expect(q('live-badge')).not.toBeNull();
    expect(q('live-visible')).not.toBeNull();
  });

  it('avant de rejoindre, rien ne se joue : ceux qui sont là attendent, personne n\'est dit jouer', async () => {
    const { q, settle } = await render();
    api.current = ok({ ...LIVE_PARKED, riders: players('Nina (bot)', 'Tom') });
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(q('live-riders')?.textContent).toContain('live.riders.readyMany');
  });

  it('propose les indices sur le morceau en cours, et pas quand la partie n\'en a aucun', async () => {
    const { q } = await render(LIVE_PLAYING);
    expect(q('hint-bar')).not.toBeNull();
    TestBed.resetTestingModule();
    const without = await render({ ...LIVE_PLAYING, hints: { ...LIVE_PLAYING.hints, perTrip: 0, remaining: 0 } });
    expect(without.q('hint-bar')).toBeNull();
  });

  it('réponse partie, résultat retenu : la pastille d\'indice est grisée', async () => {
    const { el } = await render({ ...LIVE_PLAYING, stop: { ...LIVE_PLAYING.stop!, sent: true, listenedSeconds: 1 } });
    expect(el.querySelector<HTMLButtonElement>('[data-testid="hint-button"]')!.disabled).toBe(true);
  });

  it('départ ensemble : « Ça part », « Toi » parmi les autres, qui on connaît', async () => {
    const { q } = await render({ ...LIVE_ABOARD, riders: players('Léa*', 'Tom') });
    expect(q('live-departure')?.textContent).toContain('live.starting');
    expect(q('live-avatars')?.firstElementChild?.textContent?.trim()).toBe('live.you');
    expect(q('live-riders-rest')?.textContent).toContain('live.riders.restOne');
  });

  it('le morceau se fait attendre (décompte à zéro) : l\'écran le dit, plus « Ça part »', async () => {
    const { q } = await render({ ...LIVE_ABOARD, nextInSeconds: 0 });
    expect(q('live-departure')?.textContent).toContain('live.late');
  });

  it('à bord : le compte à rebours, et « Descendre » ramène à l\'accueil', async () => {
    const { q, settle } = await render(LIVE_ABOARD);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    expect(q('live-waiting')?.textContent).toContain('5');
    expect(TestBed.inject(ShellChromeStore).immersive()).toBe(true);

    q('live-leave')!.click();
    await settle();
    expect(api.calls).toContain('leave');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('en jeu : la manche avec son chrono, sans résultat', async () => {
    const { q, el } = await render(LIVE_PLAYING);
    expect(q('live-clock')).not.toBeNull();
    expect(el.querySelector('app-track-round input')).not.toBeNull();
    expect(q('live-after')).toBeNull();
    expect(q('live-others')).toBeNull();
  });

  it('répondu avant les autres : le résultat, et combien on en attend', async () => {
    const { q } = await render(LIVE_ANSWERED);
    expect(q('live-others')?.textContent).toContain('Tom');
    expect(q('live-you')?.dataset['outcome']).toBe('found');
    // La suite se lit avant la liste, qui peut dépasser de l'écran.
    expect(q('live-waiting-others')!.compareDocumentPosition(q('live-others')!)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(q('live-waiting-others')?.textContent).toContain('live.waitingMany');
    expect(q('live-clock')).toBeNull();
  });

  it('le morceau entendu se note, et le vote part au serveur', async () => {
    const { q, settle } = await render(LIVE_ANSWERED);
    q('live-vote-less')!.click();
    await settle();
    expect(api.calls).toContain('vote:7:less');
  });

  it('tout le monde a répondu : le compte à rebours du morceau suivant', async () => {
    const { q } = await render({ ...LIVE_ANSWERED, phase: 'countdown', nextInSeconds: 4, waitingForOthers: 0 });
    expect(q('live-next')?.textContent).toContain('4');
    // Léa cherchait encore : pas de place définitive.
    expect(q('live-standing')).toBeNull();
  });

  it('morceau fini pour tous : sa place à côté du morceau suivant', async () => {
    const others = LIVE_ANSWERED.stop!.others.map(o => ({ ...o, done: true }));
    const { q } = await render({ ...LIVE_ANSWERED, phase: 'countdown', nextInSeconds: 4, waitingForOthers: 0, stop: { ...LIVE_ANSWERED.stop!, others } });
    expect(q('live-standing')?.textContent).toMatch(/2(e|nd)\s+live\.outOf/);
  });

  it('cinquième morceau : « Voir le résultat », le total, puis « Rester à bord » repart', async () => {
    const { q, el, settle } = await render({ ...LIVE_ANSWERED, trip: { ...LIVE_ANSWERED.trip!, completed: true } });
    el.querySelector<HTMLButtonElement>('app-round-next button')!.click();
    await settle();
    expect(q('live-total')?.textContent?.trim()).toBe('850');
    expect(q('live-record-outcome')?.dataset['kind']).toBe('first');

    api.boarded = ok(LIVE_ABOARD);
    q('live-stay')!.click();
    await settle();
    expect(q('live-waiting')).not.toBeNull();
  });

  it('à quai avec un record : l\'accroche et le record à battre', async () => {
    const { q } = await render(undefined, 3350);
    expect(q('live-record')?.textContent).toMatch(/3.350/);
    expect(q('live-board')?.textContent).toContain('live.pitchRecord');
  });

  describe('sur ordinateur', () => {
    const PLAYING: LiveState = { ...LIVE_PLAYING, stop: { ...LIVE_PLAYING.stop!, board: LIVE_BOARD, answered: players('Tom') } };
    const ANSWERED: LiveState = { ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, board: LIVE_BOARD } };

    it('avant de rejoindre : les joueurs à gauche, le record à droite, une seule fois', async () => {
      const { q, el } = await render(undefined, 3350, true);
      expect(q('live-left')?.querySelector('[data-testid="live-roster"]')).not.toBeNull();
      expect(q('live-right')?.querySelector('[data-testid="live-record"]')?.textContent).toMatch(/3.350/);
      expect(el.querySelectorAll('[data-testid="live-record"]')).toHaveLength(1);
      expect(q('live-avatars')).toBeNull();
    });

    it('en cherchant : le classement et qui a répondu, jamais un résultat (piège 31)', async () => {
      const { q } = await render(PLAYING, null, true);
      expect(q('live-left')?.querySelectorAll('li')).toHaveLength(3);
      expect(q('live-arrivals')?.children).toHaveLength(1);
      expect(q('live-found')).toBeNull();
      expect(q('live-reactions')).toBeNull();
      expect(q('live-riders')).toBeNull();
    });

    it('après sa réponse : qui a trouvé où, et les réactions à droite, plus sous le jeu', async () => {
      const { q, el } = await render(ANSWERED, null, true);
      expect(q('live-found')).not.toBeNull();
      expect(q('live-arrivals-text')).toBeNull();
      expect(q('live-right')?.querySelector('[data-testid="live-reactions"]')).not.toBeNull();
      expect(el.querySelectorAll('[data-testid="live-reactions"]')).toHaveLength(1);
      expect(el.querySelectorAll('[data-testid="live-others"]')).toHaveLength(1);
      expect(q('live-feed')?.textContent).toContain('Tom');
    });

    it('le dernier autre joueur part pendant qu\'on cherche : le lecteur ne bouge pas', async () => {
      const { q, el, settle } = await render(PLAYING, null, true);
      const top = () => el.querySelector('app-round-player')!.getBoundingClientRect().top;
      const before = top();
      api.current = ok({ ...PLAYING, stop: { ...PLAYING.stop!, board: [], answered: [] } });
      document.dispatchEvent(new Event('visibilitychange'));
      await settle();
      expect(q('live-arrivals-text')).toBeNull();
      expect(q('live-arrivals-slot')).not.toBeNull();
      expect(top()).toBe(before);
    });

    it('seul : ni classement, ni réactions, la manche au centre', async () => {
      const { q } = await render(LIVE_PLAYING, null, true);
      expect(q('live-left')?.textContent?.trim()).toBe('');
      expect(q('live-right')?.textContent?.trim()).toBe('');
      expect(q('live-arrivals-text')).toBeNull();
    });

    it('partie finie : le classement de la partie à gauche, sans doublon au centre', async () => {
      const { q, el, settle } = await render({ ...ANSWERED, trip: { ...ANSWERED.trip!, completed: true } }, null, true);
      el.querySelector<HTMLButtonElement>('app-round-next button')!.click();
      await settle();
      expect(q('live-ended')).not.toBeNull();
      expect(q('live-left')?.querySelector('[data-testid="live-you"]')?.textContent).toContain('850');
      // Aucun classement à lire : la page dit avec qui la partie s'est jouée.
      expect(q('live-riders')?.textContent).toContain('live.riders.playedWith');
    });
  });

  it('sur téléphone, rien ne se pose à côté du jeu', async () => {
    const { q } = await render({ ...LIVE_PLAYING, stop: { ...LIVE_PLAYING.stop!, board: LIVE_BOARD, answered: players('Tom') } });
    expect(q('live-columns')?.className).toBe('contents');
    expect([q('live-left'), q('live-right'), q('live-arrivals-text')]).toEqual([null, null, null]);
    expect(q('live-riders')).not.toBeNull();
  });

  it('mode fermé : la page le dit et ramène à l\'accueil', async () => {
    const { q, settle } = await render();
    api.current = { kind: 'closed' };
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(q('live-badge')).toBeNull();
    expect(q('live-closed')?.querySelector('a')?.getAttribute('href')).toBe('/');
  });
});

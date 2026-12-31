import { LiveStandings, NO_STANDINGS } from '../domain/live-standings';
import { TestBed } from '@angular/core/testing';
import { provideSoundsAvailable } from '../../core/sound/sound-feature';
import { FakeSoundPort, SoundPort } from '../../core/sound/sound.port';
import { FakeAudioPort, provideFakeAudio } from '../../gameplay/data-access/testing/fake-audio.port';
import { FakeWaveformPort, provideFakeWaveform } from '../../gameplay/data-access/testing/fake-waveform.port';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { LiveOutcome } from './live.api';
import { LiveState, LiveStop } from '../domain/live-state';
import { LIVE_POLL_MS, LIVE_SAFETY_POLL_MS, LiveStore, RIDER_NEWS_MS } from './live.store';
import { FakeLiveApi, FakeLiveFeed, LIVE_ABOARD, LIVE_ANSWERED, LIVE_BOARD, LIVE_PARKED, LIVE_PLAYING, LIVE_STOP, ok, players, provideFakeLiveApi } from './testing/fake-live-api';

const LIVE_DONE: LiveState = { ...LIVE_ANSWERED, trip: { ...LIVE_ANSWERED.trip!, completed: true, recordBefore: 600 } };
/** Le train est reparti sans ce joueur. */
const WITHOUT_ME: LiveStop = { ...LIVE_STOP, number: 8, playing: false, previewUrl: null };
const SUBMISSION = { trackId: 7, listenedSeconds: 1, wasExtended: false, artist: 'Daft Punk', title: null };

describe('LiveStore', () => {
  let api: FakeLiveApi;
  let feed: FakeLiveFeed;
  let audio: FakeAudioPort;
  let store: InstanceType<typeof LiveStore>;
  let round: InstanceType<typeof TrackRoundStore>;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] });
    api = new FakeLiveApi();
    feed = new FakeLiveFeed();
    audio = new FakeAudioPort();
    api.best = 600;
    TestBed.configureTestingModule({
      providers: [
        provideFakeLiveApi(api, feed), provideFakeAudio(audio), provideFakeWaveform(new FakeWaveformPort()),
        { provide: SoundPort, useValue: new FakeSoundPort() }, provideSoundsAvailable(), TrackRoundStore, LiveStore,
      ],
    });
    store = TestBed.inject(LiveStore);
    round = TestBed.inject(TrackRoundStore);
    await pass(0);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  const pass = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); TestBed.tick(); };
  /** La prochaine relecture de l'état rend celui-ci. */
  const reads = async (state: typeof LIVE_PARKED) => { api.current = ok(state); await pass(LIVE_POLL_MS); };

  it('l\'état se relit toutes les deux secondes, et plus du tout une fois la page quittée', async () => {
    expect(store.screen()).toBe('board');
    expect(api.reads).toBe(1);
    await pass(LIVE_POLL_MS * 3);
    expect(api.reads).toBe(4);

    TestBed.resetTestingModule();
    await vi.advanceTimersByTimeAsync(LIVE_POLL_MS * 3);
    expect(api.reads).toBe(4);
  });

  it('à bord, l\'état se relit pile à la fin du compte à rebours', async () => {
    await store.board();
    await reads({ ...LIVE_ABOARD, nextInSeconds: 1.2 });
    const before = api.reads;

    await pass(1200);
    expect(api.reads).toBe(before);
    await pass(50);
    expect(api.reads).toBe(before + 1);
  });

  it('une arrivée à bord s\'annonce un instant, jamais à la montée', async () => {
    api.boarded = ok({ ...LIVE_ABOARD, riders: players('Tom'), sequence: 1 });
    await store.board();
    expect(store.riders()).toEqual(players('Tom'));
    expect(store.riderNews()).toBeNull();

    await reads({ ...LIVE_ABOARD, riders: players('Léa*', 'Tom'), sequence: 2 });
    expect(store.riderNews()).toEqual(expect.objectContaining({ joined: players('Léa*'), left: [] }));

    await pass(RIDER_NEWS_MS);
    expect(store.riderNews()).toBeNull();
  });

  it('retient avec qui la partie se joue, et repart de personne à la suivante', async () => {
    await store.board();
    expect(store.ranking()).toEqual([]);
    await reads(LIVE_PLAYING);
    await reads(LIVE_ANSWERED);
    expect(store.ranking().map(r => r.rank)).toEqual([1, 2, null]);
    expect(store.companions()).toEqual(players('Léa*', 'Tom'));
    // Tom est parti depuis : il a quand même joué.
    await reads({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, others: LIVE_ANSWERED.stop!.others.slice(0, 1) } });
    expect(store.companions()).toEqual(players('Léa*', 'Tom'));

    await store.board();
    expect(store.companions()).toEqual([]);
  });

  it('sa place ne bouge pas quand un autre, qui avait fini, quitte', async () => {
    const finished = LIVE_ANSWERED.stop!.others.map(o => ({ ...o, done: true }));
    await store.board();
    await reads(LIVE_PLAYING);
    await reads({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, others: finished } });
    const standing = store.standing();
    expect(standing?.total).toBe(3);

    await reads({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, others: finished.slice(1) } });
    expect(store.standing()).toEqual(standing);
  });

  it('compte les réponses parties, la sienne comprise quand le résultat est retenu, et se tait après', async () => {
    const stop = { ...LIVE_PLAYING.stop!, players: 3 };
    await store.board();
    await reads({ ...LIVE_PLAYING, stop });
    expect(store.answers()).toBeNull();
    await reads({ ...LIVE_PLAYING, stop: { ...stop, answered: players('Tom') } });
    expect(store.answers()).toEqual({ count: 1, players: 3 });
    await reads({ ...LIVE_PLAYING, stop: { ...stop, answered: players('Tom'), sent: true } });
    expect(store.answers()).toEqual({ count: 2, players: 3 });
    await reads({ ...LIVE_PLAYING, stop: { ...stop, players: 1, sent: true } });
    expect(store.answers()).toBeNull();
    await reads(LIVE_ANSWERED);
    expect(store.answers()).toBeNull();
  });

  it('réagit au morceau dont il voit le résultat, et garde la réaction que le serveur rend', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_ANSWERED);
    expect(store.canReact()).toBe(true);
    api.current = ok({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, reaction: 'love' } });

    await store.react('love');

    expect(api.calls).toContain('react:7:love');
    expect(store.reaction()).toBe('love');
  });

  it('prend l\'indice du morceau après avoir envoyé l\'écoute, et garde celui que le serveur rend', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    const hint = { level: 1, facts: [{ kind: 'decade' as const, value: '1990' }] };
    api.hinted = { kind: 'ok', state: { ...LIVE_PLAYING, stop: { ...LIVE_STOP, hint }, hints: { ...LIVE_PLAYING.hints, remaining: 1 } } };
    round.listenMore();
    TestBed.tick();

    await store.takeHint();

    expect(api.calls.some(c => c.startsWith('listened:7:'))).toBe(true);
    expect(api.calls.findIndex(c => c.startsWith('listened:7:'))).toBeLessThan(api.calls.indexOf('hint:7'));
    expect(store.hint()).toEqual(hint);
    expect(store.hintsRemaining()).toBe(1);
    await store.takeHint();
    expect(api.calls.filter(c => c === 'hint:7')).toHaveLength(1);
  });

  it('un indice refusé se dit ; « plus d\'indice » relit le stock', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    api.hinted = { kind: 'locked' };
    await store.takeHint();
    expect(store.hintError()).toBe('locked');

    api.hinted = { kind: 'limit' };
    api.current = ok({ ...LIVE_PLAYING, hints: { ...LIVE_PLAYING.hints, remaining: 0 } });
    await store.takeHint();
    expect(store.hintError()).toBeNull();
    expect(store.hintsRemaining()).toBe(0);
  });

  it('vote sur le morceau dont il voit le résultat, même seul, et garde le vote que le serveur rend', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    expect(store.canVote()).toBe(false);
    await reads({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, others: [] } });
    expect([store.canVote(), store.canReact()]).toEqual([true, false]);
    api.current = ok({ ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, vote: 'less' } });

    await store.castVote('less');

    expect(api.calls).toContain('vote:7:less');
    expect(store.vote()).toBe('less');
  });

  it('en révélation ensemble, la réponse partie attend le résultat de tout le monde', async () => {
    await store.board();
    await reads({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, sent: true } });
    expect(store.waitingReveal()).toBe(true);
    expect(round.phase()).toBe('submitting');
    expect(api.calls.filter(c => c.startsWith('answer:'))).toEqual([]);

    await reads(LIVE_ANSWERED);
    expect(round.phase()).toBe('revealed');
    expect(store.waitingReveal()).toBe(false);
  });

  it('en révélation ensemble, un nouvel envoi refusé « déjà répondu » n\'est pas un échec', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    api.answered = { kind: 'refused' };
    api.current = ok({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, sent: true } });
    round.timeUp({ artist: 'Daft Punk', title: null });

    await store.submit(SUBMISSION);

    expect(round.phase()).toBe('submitting');
  });

  it('en direct : connecté une fois à bord, l\'état poussé lance la manche, et la relecture s\'espace', async () => {
    api.boarded = ok({ ...LIVE_ABOARD, push: true, sequence: 10 });
    api.current = api.boarded;
    expect(feed.opens).toBe(0);
    await store.board();
    expect(feed.connected).toBe(true);

    feed.push({ ...LIVE_PLAYING, push: true, sequence: 11 });
    expect(store.screen()).toBe('round');

    // Une relecture plus ancienne que l'état poussé ne ramène pas au compte à rebours.
    await pass(LIVE_POLL_MS);
    expect(store.isPlaying()).toBe(true);
    const reads = api.reads;
    await pass(LIVE_SAFETY_POLL_MS - 1);
    expect(api.reads).toBe(reads);
    await pass(1);
    expect(api.reads).toBe(reads + 1);

    await store.leave();
    expect(feed.connected).toBe(false);
  });

  it('monter déverrouille le son dans le clic, puis attend le départ', async () => {
    const boarding = store.board();
    expect(audio.calls).toContain('unlock');
    await boarding;

    expect(store.screen()).toBe('waiting');
    expect(store.nextIn()).toBe(5);
    await pass(1000);
    expect(store.nextIn()).toBeCloseTo(4, 1);
  });

  it('un morceau parti sans lui ne se joue pas : il attend le suivant', async () => {
    await store.board();
    await reads({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, playing: false, previewUrl: null } });
    expect(store.screen()).toBe('waiting');
    expect(round.phase()).toBeNull();
  });

  it('le départ lance la manche une seule fois, les relectures suivantes ne la relancent pas', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, remainingSeconds: 58 } });

    expect(store.screen()).toBe('round');
    expect(audio.calls.filter(c => c.startsWith('load'))).toEqual(['load https://cdn.example/a.mp3']);
    expect(api.calls).toContain('listened:7:0.5');
  });

  it('sans avoir appuyé sur « Monter » (page rechargée), rien ne joue : « Reprendre »', async () => {
    await reads(LIVE_PLAYING);
    expect(store.screen()).toBe('board');
    expect(store.canResume()).toBe(true);
    expect(round.phase()).toBeNull();
  });

  it('la réponse montre le résultat tout de suite, avec ceux qu\'on attend encore', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    round.submit({ artist: 'Daft Punk', title: null });
    await store.submit(SUBMISSION);

    expect(round.phase()).toBe('revealed');
    expect(store.roundResult()?.correctTitle).toBe('Get Lucky');
    expect(store.breakdown()).not.toBeNull();
    expect(store.waitingForOthers()).toBe(2);
  });

  it('une relecture partie avant la réponse et arrivée après est ignorée', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    let release!: () => void;
    api.holdState = new Promise<void>(resolve => { release = resolve; });
    await pass(LIVE_POLL_MS);
    round.submit({ artist: 'Daft Punk', title: null });
    await store.submit(SUBMISSION);
    release();
    await pass(0);

    expect(store.reveal()).not.toBeNull();
  });

  it('une réponse en panne garde la saisie et propose « Réessayer » ; le résultat arrivé entre-temps l\'emporte', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    api.answered = { kind: 'error' };
    round.submit({ artist: 'Daft Punk', title: null });
    await store.submit(SUBMISSION);
    expect(round.phase()).toBe('submit-error');

    await reads(LIVE_ANSWERED);
    expect(round.phase()).toBe('revealed');
  });

  it('une réponse refusée (temps écoulé) relit l\'état : le résultat vient du serveur', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    api.answered = { kind: 'refused' };
    api.current = ok(LIVE_ANSWERED);
    round.submit({ artist: 'Daft Punk', title: null });
    await store.submit(SUBMISSION);
    expect(round.phase()).toBe('revealed');
  });

  it.each(['loading', 'error'] as const)('le temps fermé par le serveur révèle le morceau, lecteur en état « %s »', async state => {
    await store.board();
    await reads(LIVE_PLAYING);
    audio.emit(state);
    TestBed.tick();
    await pass(0);
    await reads(LIVE_ANSWERED);
    expect(round.phase()).toBe('revealed');
  });

  it('le temps écoulé se dit à zéro, jamais une fois le résultat connu', async () => {
    await store.board();
    await reads({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, remainingSeconds: 1 } });
    expect(store.timeUp()).toBe(false);
    await pass(1200);
    expect(store.timeUp()).toBe(true);
    await reads(LIVE_ANSWERED);
    expect(store.timeUp()).toBe(false);
  });

  it('son trajet fini, le résultat reste à l\'écran quand les autres repartent sans lui', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_DONE);
    await reads({ ...LIVE_DONE, stop: WITHOUT_ME });

    expect(store.screen()).toBe('round');
    expect(store.reveal()?.score).toBe(850);
    // Celui qui cherchait encore n'est plus annoncé : ce morceau est fini.
    expect(store.others().map(o => o.pseudo)).toEqual(['Tom']);
    // Son résultat n'est pas connu : la place non plus.
    expect(store.standing()).toBeNull();
    expect(store.trip()?.completed).toBe(true);
    expect(round.phase()).toBe('revealed');
  });

  it.each([[false, 'waiting'], [true, 'ended']] as const)('revenu de veille après le départ du suivant (trajet fini : %s) : sa manche se ferme, écran « %s »', async (completed, screen) => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads({ ...LIVE_ANSWERED, stop: WITHOUT_ME, trip: { ...LIVE_ANSWERED.trip!, completed } });

    expect(store.screen()).toBe(screen);
    expect(round.phase()).toBeNull();
  });

  it('deux relectures arrivées dans le désordre : la plus ancienne est ignorée', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    let release!: () => void;
    api.holdState = new Promise<void>(resolve => { release = resolve; });
    await pass(LIVE_POLL_MS);
    api.current = ok({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, number: 8 } });
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(0);
    release();
    await pass(0);

    expect(store.startedStop()).toBe(8);
    expect(audio.calls.filter(c => c.startsWith('load'))).toHaveLength(2);
  });

  it('la réponse à un envoi arrivée après le départ du suivant ne ramène pas en arrière', async () => {
    await store.board();
    await reads({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, number: 8 } });
    await store.submit(SUBMISSION);
    expect(store.startedStop()).toBe(8);
    expect(store.reveal()).toBeNull();
    expect(store.others()).toEqual([]);
  });

  it('« Monter » en panne le dit, et se réessaie', async () => {
    api.boarded = { kind: 'error' };
    await store.board();
    expect(store.screen()).toBe('board');
    expect(store.boardFailed()).toBe(true);
    api.boarded = ok(LIVE_ABOARD);
    await store.board();
    expect(store.boardFailed()).toBe(false);
  });

  it('oublié par le serveur, le joueur retrouve « Monter »', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_PARKED);
    expect(store.screen()).toBe('board');
    expect(round.phase()).toBeNull();
  });

  it('mode fermé ou sans droit : la page le dit', async () => {
    api.current = { kind: 'closed' };
    await pass(LIVE_POLL_MS);
    expect(store.screen()).toBe('closed');
    api.current = { kind: 'not_allowed' };
    await pass(LIVE_POLL_MS);
    expect(store.screen()).toBe('not_allowed');
  });

  it('la coupure ne se dit qu\'à la troisième relecture ratée, et s\'efface au retour', async () => {
    api.current = { kind: 'error' };
    await pass(LIVE_POLL_MS * 2);
    expect(store.offline()).toBe(false);
    await pass(LIVE_POLL_MS);
    expect(store.offline()).toBe(true);
    await reads(LIVE_PARKED);
    expect(store.offline()).toBe(false);
  });

  it('le retour sur la page relit l\'état sans attendre', async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await pass(0);
    expect(api.reads).toBe(2);
  });

  it('un trajet terminé se compare au record d\'avant lui, et devient le record s\'il fait mieux', async () => {
    expect(store.record()).toBe(600);
    await store.board();
    await reads(LIVE_PLAYING);
    expect(store.outcome()).toBeNull();
    await reads(LIVE_DONE);
    await reads(LIVE_DONE);

    expect(store.outcome()).toEqual({ kind: 'beaten', gap: 250 });
    expect(store.record()).toBe(850);
  });

  it('la fin affichée se met à jour : l\'attente du dernier morceau arrive après coup', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_DONE);
    store.showEnd();
    await reads({ ...LIVE_DONE, trip: { ...LIVE_DONE.trip!, averageWaitSeconds: 12 } });

    expect(store.ended()?.averageWaitSeconds).toBe(12);
  });

  it('la fin lit les classements, puis à chaque morceau qui finit ; la partie suivante repart sans eux', async () => {
    const ranked = { group: null, everyone: { today: true, players: 6, rows: [], own: null } };
    api.ranked = ranked;
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_DONE);
    expect(api.calls).not.toContain('standings');
    store.showEnd();
    expect(store.standings()).toBeNull();
    await reads(LIVE_DONE);
    await reads(LIVE_DONE);
    expect(store.standings()).toEqual(ranked);
    expect(api.calls.filter(c => c === 'standings')).toHaveLength(1);

    // Le morceau se ferme pour tous : on relit. Une lecture perdue garde ce qui est à l'écran.
    await reads({ ...LIVE_DONE, phase: 'playing' });
    api.ranked = null;
    await reads({ ...LIVE_DONE, phase: 'countdown' });
    expect(api.calls.filter(c => c === 'standings').length).toBeGreaterThan(1);
    expect(store.standings()).toEqual(ranked);

    await store.board();
    expect(store.standings()).toBeNull();
  });

  it('des classements arrivés après le départ ne reviennent pas à l\'écran', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_DONE);
    let arrive!: (standings: LiveStandings) => void;
    vi.spyOn(api, 'standings').mockReturnValue(new Promise(resolve => (arrive = resolve)));
    store.showEnd();
    await store.leave();
    arrive(NO_STANDINGS);
    await Promise.resolve();
    expect(store.standings()).toBeNull();
  });

  it('un trajet manqué garde le record, même posé sur un autre appareil', async () => {
    await reads({ ...LIVE_DONE, trip: { ...LIVE_DONE.trip!, recordBefore: 900 } });
    expect(store.record()).toBe(900);
    expect(store.outcome()).toEqual({ kind: 'below', gap: 50 });
  });

  it('la réponse tardive d\'un trajet quitté ne touche pas le nouveau', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    let arrive!: (outcome: LiveOutcome) => void;
    vi.spyOn(api, 'answer').mockReturnValue(new Promise(resolve => (arrive = resolve)));
    const sending = store.submit(SUBMISSION);
    await reads(LIVE_DONE);
    store.showEnd();
    api.current = ok(LIVE_PARKED);
    await store.board();
    arrive(ok(LIVE_DONE));
    await sending;

    expect(store.outcome()).toBeNull();
    expect(store.train()?.trip?.completed ?? false).toBe(false);
  });

  it('« Rester à bord » après la fin repart pour un trajet neuf', async () => {
    await store.board();
    await reads(LIVE_PLAYING);
    await reads(LIVE_DONE);
    store.showEnd();
    expect(store.screen()).toBe('ended');
    // Le serveur l'a oublié (redéploiement) : son total reste à l'écran.
    await reads(LIVE_PARKED);
    expect(store.trip()?.totalScore).toBe(850);
    expect(round.phase()).toBeNull();

    await store.board();
    expect(store.screen()).toBe('waiting');
    expect(store.outcome()).toBeNull();
  });

  it('descendre coupe la manche et prévient le serveur', async () => {
    api.boarded = ok(LIVE_ABOARD);
    await store.board();
    await reads(LIVE_PLAYING);
    await store.leave();
    expect(api.calls).toContain('leave');
    expect(round.phase()).toBeNull();
  });

  describe('le classement de la partie', () => {
    const DONE = { ...LIVE_ANSWERED, stop: { ...LIVE_ANSWERED.stop!, board: LIVE_BOARD } };
    const totals = () => store.tripRanking().map(l => [l.pseudo, l.total, l.state]);
    const join = async (state: LiveState) => { api.boarded = ok(state); await store.board(); await pass(0); };

    it('avant sa réponse, les points d\'avant ; après, ceux du morceau en plus', async () => {
      await join({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, board: LIVE_BOARD } });
      expect(totals()).toEqual([['Léa', 700, 'searching'], ['', 0, 'searching'], ['Tom', 0, 'answered']]);
      expect(store.found()).toEqual([]);
      await reads(DONE);
      expect(totals()).toEqual([['Tom', 1000, 'done'], ['', 850, 'done'], ['Léa', 700, 'searching']]);
      expect(store.found().find(s => s.seconds === 1)?.you).toBe(true);
      expect(store.reactions().map(r => r.pseudo)).toEqual(['Tom']);
    });

    it('le jeu repart sans lui : qui cherchait encore disparaît, qui avait fini reste', async () => {
      await join(DONE);
      await reads({ ...DONE, stop: WITHOUT_ME });
      expect(totals().map(l => l[0])).toEqual(['Tom', '']);
      // Léa était peut-être devant : aucune place ne s'annonce.
      expect(store.tripRanking().map(l => l.rank)).toEqual([null, null]);
    });

    it('sa partie finie à l\'écran, les autres terminent : le classement les suit', async () => {
      const last = { ...DONE, trip: LIVE_DONE.trip };
      await join(last);
      store.showEnd();
      await reads({ ...last, stop: { ...last.stop, others: last.stop.others.map(o => ({ ...o, done: true, score: o.pseudo === 'Léa' ? 550 : o.score })) } });
      expect(totals()).toEqual([['Léa', 1250, 'done'], ['Tom', 1000, 'done'], ['', 850, 'done']]);
    });

    it('sa partie se finit en veille, en plein morceau : pas de classement, il manquerait les points des autres', async () => {
      await join({ ...LIVE_PLAYING, stop: { ...LIVE_STOP, board: LIVE_BOARD } });
      await reads({ ...LIVE_DONE, stop: WITHOUT_ME });
      expect(store.screen()).toBe('ended');
      expect(store.tripRanking()).toEqual([]);
    });

    it('sa réaction reste avec celles des autres quand le jeu repart sans lui', async () => {
      await join({ ...DONE, stop: { ...DONE.stop, reaction: 'love' } });
      await reads({ ...DONE, stop: WITHOUT_ME });
      expect(store.reactions().map(r => [r.pseudo, r.you])).toEqual([['', true], ['Tom', false]]);
    });

    it('l\'écart à son record se dit après chaque résultat, jamais sans record', async () => {
      await join(DONE);
      expect(store.toRecord()).toBeNull();
      await reads({ ...DONE, trip: { ...DONE.trip!, recordBefore: 3100 } });
      expect(store.toRecord()).toEqual({ kind: 'below', gap: 2250 });
    });
  });
});

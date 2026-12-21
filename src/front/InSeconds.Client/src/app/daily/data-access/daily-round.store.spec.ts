import { TestBed } from '@angular/core/testing';
import { SessionLoader } from '../../account/data-access/session-loader';
import { FakeAudioPort, provideFakeAudio } from '../../gameplay/data-access/testing/fake-audio.port';
import { FakeWaveformPort, provideFakeWaveform } from '../../gameplay/data-access/testing/fake-waveform.port';
import { listeningKey } from '../../gameplay/data-access/listening-memory';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { RoundSubmission } from '../../gameplay/domain/track-round';
import { provideSoundsAvailable } from '../../core/sound/sound-feature';
import { FakeSoundPort, SoundPort } from '../../core/sound/sound.port';
import { MemoryStoragePort, StoragePort } from '../../core/storage/storage.port';
import { DailyRoundStore } from './daily-round.store';
import { HomeStore } from './home.store';
import { ANSWERED, FakeDailyApi, SESSION, TODAY, provideFakeDailyApi } from './testing/fake-daily-api';

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('DailyRoundStore', () => {
  let api: FakeDailyApi;
  let audio: FakeAudioPort;
  let sounds: FakeSoundPort;
  let storage: MemoryStoragePort;
  let guestCreated: number;
  let store: InstanceType<typeof DailyRoundStore>;
  let home: InstanceType<typeof HomeStore>;
  let round: InstanceType<typeof TrackRoundStore>;

  beforeEach(() => {
    api = new FakeDailyApi();
    audio = new FakeAudioPort();
    sounds = new FakeSoundPort();
    guestCreated = 0;
    storage = new MemoryStoragePort();
    openPage();
  });

  /** La page qui s'ouvre, ou se recharge : des stores neufs, le même serveur et le même stockage de l'appareil. */
  function openPage(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideFakeDailyApi(api),
        provideFakeAudio(audio),
        { provide: SoundPort, useValue: sounds },
        provideSoundsAvailable(),
        { provide: StoragePort, useValue: storage },
        provideFakeWaveform(new FakeWaveformPort()),
        { provide: SessionLoader, useValue: { ensureGuest: async () => { guestCreated++; } } },
        TrackRoundStore,
        HomeStore,
        DailyRoundStore,
      ],
    });
    store = TestBed.inject(DailyRoundStore);
    home = TestBed.inject(HomeStore);
    round = TestBed.inject(TrackRoundStore);
  }

  const submissionOf = (position: number, seconds = 1): RoundSubmission =>
    ({ trackId: position, listenedSeconds: seconds, wasExtended: false, artist: 'A', title: 'T' });

  /** L'accueil lit l'état du jour, puis le clic ouvre la manche, qui crée la partie ; le lecteur annonce son extrait prêt. */
  async function startGame(): Promise<void> {
    await home.init();
    await store.begin();
    audio.emit('ready');
    TestBed.tick();
  }

  /** Répond aux trois morceaux et enchaîne jusqu'au résultat. */
  async function playAll(): Promise<void> {
    for (const position of [1, 2, 3]) {
      await store.submit(submissionOf(position));
      store.nextTrack();
    }
    await flush();
  }

  describe('bruitages', () => {
    it('la révélation joue le son de la réponse, la fin du défi son jingle, et le clic déverrouille le son', async () => {
      api.answer = a => ANSWERED(a.position, a.position === 2 ? { artistCorrect: true, titleCorrect: false } : a.position === 3 ? { artistCorrect: false, titleCorrect: false } : {});
      await startGame();
      expect(sounds.unlocks).toBeGreaterThan(0);
      for (const position of [1, 2, 3]) {
        await store.submit(submissionOf(position));
        store.nextTrack();
      }
      await flush();
      expect(sounds.played).toEqual(['correct', 'partial', 'wrong', 'finish']);
      home.stopCountdown();
    });

    it('une seconde tentative offerte joue le son « faux », jamais « à moitié juste » (piège 51)', async () => {
      api.retriesToOffer = 1;
      await startGame();
      round.submit({ artist: 'A', title: 'T' });
      await store.submit(submissionOf(1));
      expect(sounds.played).toEqual(['wrong']);
    });
  });

  describe('arrivée sur la manche', () => {
    it("un retour à l'accueil pendant l'ouverture ne crée aucune partie et ne lance aucun son", async () => {
      await home.init();
      api.calls.length = 0;

      const pending = store.begin();
      store.dispose();
      const exit = await pending;

      expect(exit).toBe('home');
      expect(audio.calls).not.toContain('playUntil 0.5');
      expect(api.calls).not.toContain('start');
    });

    it("crée l'identité, lit les réglages, démarre la partie et lance le premier morceau, sans rien relire de l'état du jour", async () => {
      await home.init();
      api.calls.length = 0;

      await store.begin();

      expect(guestCreated).toBe(1);
      expect(api.calls).toEqual(['settings', 'start']);
      expect(store.phase()).toBe('playing');
      expect(store.sessionId()).toBe(11);
      expect(store.position()).toBe(1);
      expect(round.phase()).toBe('loading');
      expect(audio.calls).toEqual(['unlock', 'stop', 'load https://cdn.example/1.mp3 next https://cdn.example/2.mp3', 'playUntil 0.5']);
    });

    it("la partie lancée rend l'état lu par l'accueil périmé et lui donne la série du serveur", async () => {
      await home.init();

      await store.begin();

      expect(home.stale()).toBe(true);
    });

    it('une reprise relit les réponses, le plancher d\'écoute et le palier du morceau en cours (piège 35)', async () => {
      api.start = {
        kind: 'ok',
        session: SESSION({
          isResuming: true,
          nextPosition: 2,
          completedAnswers: [ANSWERED(1, { score: 700 })],
          currentTrack: { position: 2, listenedSeconds: 2, failedAttempts: 0, artistFound: false, titleFound: false },
        }),
      };

      await home.init();
      await store.begin();

      expect(store.position()).toBe(2);
      expect(store.totalScore()).toBe(700);
      // Les paliers sous les 2 s déjà écoutées ne sont plus proposés.
      expect(round.steps()).toEqual([2, 5]);
    });

    it("une partie déjà finie ou abandonnée ailleurs : la manche rend la main, l'accueil dit « déjà joué »", async () => {
      api.start = { kind: 'already_played', abandoned: true };
      await home.init();

      const exit = await store.begin();
      await flush();

      expect(exit).toBe('home');
      expect(home.screen()).toBe('already_played');
      expect(home.abandoned()).toBe(true);
      expect(store.isPlaying()).toBe(false);
      home.stopCountdown();
    });

    it("pool insuffisant : l'accueil dit « pas de défi » ; échec : erreur", async () => {
      api.start = { kind: 'no_challenge' };
      expect(await store.begin()).toBe('home');
      expect(home.screen()).toBe('no_challenge');

      api.start = { kind: 'error' };
      expect(await store.begin()).toBe('home');
      expect(home.screen()).toBe('error');
    });

    it("des réglages illisibles mènent à l'erreur sans démarrer de partie", async () => {
      api.settings = new Error('500');

      expect(await store.begin()).toBe('home');

      expect(home.screen()).toBe('error');
      expect(api.calls).not.toContain('start');
    });
  });

  describe('une manche', () => {
    it("envoie chaque palier choisi au serveur, une seule fois (c'est ce qui fixe le plancher)", async () => {
      await startGame();
      TestBed.tick();
      await flush();
      expect(api.calls).toContain('listening 11/1/0.5');

      round.listenMore();
      TestBed.tick();
      await flush();
      expect(api.calls.filter(c => c.startsWith('listening'))).toEqual(['listening 11/1/0.5', 'listening 11/1/1']);
    });

    it("hors réseau, l'écoute reste due : la page rechargée reprend à ce palier, puis le dit au serveur (piège 35)", async () => {
      api.listeningDown = true;
      await startGame();
      await flush();
      round.listenMore();
      TestBed.tick();
      await flush();

      // La page rechargée : le serveur n'a rien vu de l'écoute, il ne rend aucun morceau en cours.
      api.listeningDown = false;
      openPage();
      api.calls.length = 0;
      await startGame();
      await flush();

      expect(round.steps()).toEqual([1, 2, 5]);
      expect(api.calls).toContain('listening 11/1/1');

      // Le serveur l'a reçue : l'appareil n'a plus rien à retenir.
      openPage();
      await startGame();
      expect(round.steps()).toEqual([0.5, 1, 2, 5]);
    });

    it.each([
      ['la réponse acceptée porte la durée', async () => { await store.submit(submissionOf(1)); }],
      ['la partie est abandonnée', async () => { await store.abandon(); }],
    ])("l'écoute due ne reste pas sur l'appareil quand %s", async (_, finish) => {
      api.listeningDown = true;
      await startGame();
      await flush();
      expect(storage.get(listeningKey('daily'))).not.toBeNull();

      await finish();

      expect(storage.get(listeningKey('daily'))).toBeNull();
      home.stopCountdown();
    });

    it("enregistre la réponse, la révèle et additionne les points", async () => {
      await startGame();
      round.submit({ artist: 'A', title: 'T' });

      await store.submit(submissionOf(1));

      expect(api.calls).toContain('answer 11/1/1');
      expect(round.phase()).toBe('revealed');
      expect(store.totalScore()).toBe(850);
      expect(store.roundScore()).toBe(850);
      expect(store.roundResult()?.correctArtist).toBe('Artiste 1');
      expect(store.roundDeezerTrackId()).toBe(101);
    });

    it("une seconde tentative offerte ne compte rien et ne révèle rien : la saisie revient, au même palier, au prix réduit (piège 51)", async () => {
      await startGame();
      audio.emit('finished');
      TestBed.tick();
      api.retriesToOffer = 1;
      round.listenMore();
      expect(round.stake()).toBe(850);
      round.submit({ artist: 'A', title: 'T' });

      await store.submit(submissionOf(1));

      expect(round.phase()).toBe('listened');
      expect(round.isRetry()).toBe(true);
      expect(round.retryOffers()).toBe(1);
      expect(store.results()).toEqual([]);
      expect(round.stake()).toBe(595);
      expect(round.chosenSeconds()).toBe(1);
    });

    it("une seconde tentative offerte garde ce qui était juste pour les pastilles, et joue le son de ce qui est trouvé", async () => {
      await startGame();
      audio.emit('finished');
      TestBed.tick();
      api.retriesToOffer = 1;
      api.retryVerdict = { artistFound: true, titleFound: false };
      round.submit({ artist: 'A', title: 'T' });

      await store.submit(submissionOf(1));

      expect(round.retryVerdict()).toEqual({ artistFound: true, titleFound: false });
      expect(sounds.played).toContain('partial');
    });

    it("la seconde réponse est définitive : elle est corrigée et révélée, jamais une troisième tentative", async () => {
      await startGame();
      audio.emit('finished');
      TestBed.tick();
      api.retriesToOffer = 1;
      round.submit({ artist: 'A', title: 'T' });
      await store.submit(submissionOf(1));

      round.submit({ artist: 'B', title: 'U' });
      await store.submit(submissionOf(1));

      expect(round.phase()).toBe('revealed');
      expect(store.results()).toHaveLength(1);
    });

    it("une reprise au milieu de la seconde tentative la garde (les points en jeu sont réduits)", async () => {
      api.start = {
        kind: 'ok',
        session: SESSION({
          isResuming: true,
          nextPosition: 1,
          currentTrack: { position: 1, listenedSeconds: 1, failedAttempts: 1, artistFound: true, titleFound: false },
        }),
      };

      await startGame();

      expect(round.isRetry()).toBe(true);
      expect(round.retryOffers()).toBe(0);
      expect(round.retryVerdict()).toEqual({ artistFound: true, titleFound: false });
      expect(round.stake()).toBe(595);
    });

    it("sur un échec d'envoi, rien n'est enregistré : le joueur reste sur le morceau avec « Réessayer » (piège 32)", async () => {
      await startGame();
      api.answer = () => new Error('503');
      round.submit({ artist: 'A', title: 'T' });

      await store.submit(submissionOf(1));

      expect(round.phase()).toBe('submit-error');
      expect(store.results()).toEqual([]);
      expect(store.totalScore()).toBe(0);
    });

    it('un extrait illisible redemande seul une adresse fraîche en reprenant la partie (piège 14)', async () => {
      await startGame();
      api.start = { kind: 'ok', session: SESSION({ isResuming: true, tracks: [1, 2, 3].map(position => ({ position, previewUrl: `https://cdn.example/${position}-frais.mp3` })) }) };
      audio.calls.length = 0;

      audio.emit('error');
      TestBed.tick();
      await flush();

      expect(api.calls.filter(c => c === 'start')).toHaveLength(2);
      expect(audio.calls).toContain('load https://cdn.example/1-frais.mp3 next https://cdn.example/2.mp3');
      expect(round.phase()).toBe('loading');
    });

    it('un morceau dont Deezer a retiré l\'extrait en cours de journée passe en « aperçu non disponible », sans relancer l\'adresse morte', async () => {
      await startGame();
      api.start = { kind: 'ok', session: SESSION({ isResuming: true, tracks: [{ position: 1, previewUrl: '' }, { position: 2, previewUrl: 'https://cdn.example/2.mp3' }] }) };
      audio.calls.length = 0;

      audio.emit('error');
      TestBed.tick();
      await flush();

      expect(round.phase()).toBe('no-preview');
      expect(audio.calls.some(c => c.startsWith('load'))).toBe(false);
      expect(round.skipUnplayable()).toMatchObject({ trackId: 1, artist: null, title: null });
    });

    it('une partie qui ne se reprend plus pendant la redemande garde l\'adresse (échec, pas « plus d\'extrait »)', async () => {
      await startGame();
      api.start = { kind: 'already_played', abandoned: false };
      audio.calls.length = 0;

      audio.emit('error');
      TestBed.tick();
      await flush();

      expect(audio.calls).toContain('load https://cdn.example/1.mp3 next https://cdn.example/2.mp3');
      expect(round.phase()).toBe('loading');
    });

    it('« Piste suivante » lance le morceau suivant, en arrière-plan celui d\'après', async () => {
      await startGame();
      await store.submit(submissionOf(1));
      audio.calls.length = 0;

      expect(store.nextTrack()).toBe('playing');

      expect(store.position()).toBe(2);
      expect(store.isLastTrack()).toBe(false);
      expect(audio.calls).toEqual(['unlock', 'stop', 'load https://cdn.example/2.mp3 next https://cdn.example/3.mp3', 'playUntil 0.5']);
    });

    it("après le dernier morceau : la manche rend la main, le résultat se lit sur l'accueil avec les statistiques et la série relues", async () => {
      await startGame();
      for (const position of [1, 2]) {
        await store.submit(submissionOf(position));
        store.nextTrack();
      }
      await store.submit(submissionOf(3));

      expect(store.nextTrack()).toBe('home');
      await flush();

      expect(store.isPlaying()).toBe(false);
      expect(round.phase()).toBeNull();
      expect(home.screen()).toBe('done');
      expect(home.canShare()).toBe(true);
      expect(home.totalScore()).toBe(2550);
      expect(home.stale()).toBe(false);
      expect(api.calls).toContain('stats');
      // L'état du jour de l'accueil, puis la série relue après la dernière réponse.
      expect(api.calls.filter(c => c === 'today')).toHaveLength(2);
      home.stopCountdown();
    });

    it("compte la partie qui vient de finir avant que l'état du jour ne la compte", async () => {
      api.today = TODAY({ completedGames: 3 });
      await startGame();
      api.today = TODAY({ state: 'already_played', completedGames: 4 });
      await playAll();

      expect(home.screen()).toBe('done');
      expect(home.gamesPlayed()).toBe(4);
      home.stopCountdown();
    });
  });

  describe('l\'extrait d\'un morceau n\'est donné qu\'au moment de le jouer (#983)', () => {
    it('le morceau suivant se lance avec l\'adresse rendue par la réponse, sans redemande', async () => {
      await startGame();
      api.nextPreviewUrl = 'https://cdn.example/suivant.mp3';
      api.calls.length = 0;

      await store.submit(submissionOf(1));
      store.nextTrack();

      expect(api.calls).not.toContain('start');
      expect(audio.calls.some(call => call.startsWith('load https://cdn.example/suivant.mp3'))).toBe(true);
    });

    it('sans adresse dans la réponse (Deezer n\'a pas répondu), elle se redemande avant de lancer le morceau suivant', async () => {
      await startGame();
      api.nextPreviewUrl = null;
      api.calls.length = 0;

      await store.submit(submissionOf(1));
      await flush();
      store.nextTrack();
      await flush();

      expect(api.calls).toContain('start');
      expect(audio.calls.some(call => call.startsWith('load https://cdn.example/2.mp3'))).toBe(true);
    });
  });

  describe('adresse du morceau suivant introuvable (#983)', () => {
    afterEach(() => vi.useRealTimers());

    it('Deezer ne répond pas : trois essais, puis le morceau se passe comme un morceau sans extrait', async () => {
      await startGame();
      api.nextPreviewUrl = null;
      api.start = new Error('Deezer indisponible');
      await store.submit(submissionOf(1));
      await flush();
      api.calls.length = 0;
      vi.useFakeTimers();

      store.nextTrack();
      await vi.advanceTimersByTimeAsync(2000);

      expect(api.calls.filter(call => call === 'start')).toHaveLength(3);
      expect(round.round()?.phase).toBe('no-preview');
    });
  });

  describe('abandon', () => {
    it("en cours de partie : la partie est abandonnée, le son coupé, l'accueil dit « déjà joué »", async () => {
      await startGame();

      expect(await store.abandon()).toBe(true);
      await flush();

      expect(api.calls).toContain('abandon 11');
      expect(home.screen()).toBe('already_played');
      expect(home.abandoned()).toBe(true);
      expect(store.abandonLoading()).toBe(false);
      expect(store.isPlaying()).toBe(false);
      expect(round.phase()).toBeNull();
      home.stopCountdown();
    });

    it("un échec d'abandon laisse la partie en cours", async () => {
      await startGame();
      api.abandonError = true;

      expect(await store.abandon()).toBe(false);

      expect(store.isPlaying()).toBe(true);
      expect(home.screen()).not.toBe('already_played');
    });
  });

  describe('retour de l\'onglet au premier plan en pleine partie', () => {
    it("une partie finie ailleurs pendant qu'on joue arrête la manche : l'accueil dit « déjà joué »", async () => {
      await startGame();
      api.today = TODAY({ state: 'already_played' });

      const exit = await store.refresh();
      await flush();

      expect(exit).toBe('home');
      expect(home.screen()).toBe('already_played');
      expect(round.phase()).toBeNull();
      home.stopCountdown();
    });

    it("pendant la révélation du dernier morceau, le retour de l'onglet ne saute pas le récap", async () => {
      await startGame();
      for (const position of [1, 2]) {
        await store.submit(submissionOf(position));
        store.nextTrack();
      }
      await store.submit(submissionOf(3));
      api.today = TODAY({ state: 'already_played' });

      expect(await store.refresh()).toBe('playing');

      expect(store.isPlaying()).toBe(true);
    });

    it("jamais de retour à l'accueil ni à la reprise pendant la partie", async () => {
      await startGame();
      api.today = TODAY({ state: 'resumable' });

      expect(await store.refresh()).toBe('playing');

      expect(store.isPlaying()).toBe(true);
    });

    it("minuit passé en pleine manche : le défi est celui d'un autre jour, la manche s'arrête (pas de fenêtre de grâce)", async () => {
      await startGame();
      api.today = TODAY({ state: 'can_start' });

      const exit = await store.refresh();

      expect(exit).toBe('home');
      expect(store.isPlaying()).toBe(false);
      expect(round.phase()).toBeNull();
    });
  });

  describe('minuit passé en pleine manche : le serveur refuse la partie (409 daily.abandoned)', () => {
    const dayOver = { status: 409, code: 'daily.abandoned' };

    it('une réponse refusée arrête la manche au lieu de proposer « Réessayer » sans fin', async () => {
      await startGame();
      api.today = TODAY({ state: 'can_start' });
      api.submitFailure = dayOver;

      const exit = await store.submit(submissionOf(1));

      expect(exit).toBe('home');
      expect(store.isPlaying()).toBe(false);
      expect(round.phase()).toBeNull();
    });

    it("l'abandon d'une partie qui ne se joue plus rend la main à la page, qui retourne à l'accueil", async () => {
      await startGame();
      api.today = TODAY({ state: 'can_start' });
      api.abandonFailure = dayOver;

      expect(await store.abandon()).toBe(true);

      expect(store.isPlaying()).toBe(false);
    });

    it('un autre échec laisse la manche en cours (Réessayer)', async () => {
      await startGame();
      api.submitFailure = { status: 500, code: 'common.unexpected' };

      expect(await store.submit(submissionOf(1))).toBe('playing');

      expect(store.isPlaying()).toBe(true);
    });
  });

  describe('indices', () => {
    it("le stock vient de la partie, et rien n'est pris au départ", async () => {
      await startGame();

      expect(store.hintsPerChallenge()).toBe(2);
      expect(store.hintsRemaining()).toBe(2);
      expect(store.hint()).toBeNull();
    });

    it("le niveau offert suit le palier choisi : rien avant le premier seuil, puis la décennie", async () => {
      await startGame();
      expect(store.hintLevelOffered()).toBe(0);

      round.listenMore();

      expect(store.hintLevelOffered()).toBe(1);
      expect(store.firstHintSeconds()).toBe(1);
    });

    it("prendre l'indice garde ce que le serveur rend et baisse le stock", async () => {
      await startGame();
      round.listenMore();

      await store.takeHint();

      expect(api.calls).toContain('hint 11/1');
      expect(store.hint()?.level).toBe(1);
      expect(store.hintsRemaining()).toBe(1);
    });

    it('un second appel sur le même morceau ne redemande rien', async () => {
      await startGame();
      round.listenMore();
      await store.takeHint();

      await store.takeHint();

      expect(api.calls.filter(c => c.startsWith('hint '))).toHaveLength(1);
    });

    it("le morceau suivant repart sans indice mais garde le stock du défi", async () => {
      await startGame();
      round.listenMore();
      await store.takeHint();
      await store.submit(submissionOf(1));

      store.nextTrack();

      expect(store.hint()).toBeNull();
      expect(store.hintsRemaining()).toBe(1);
    });

    it("le serveur dit « plus d'indice » : le stock se vide, aucun indice n'apparaît", async () => {
      await startGame();
      round.listenMore();
      api.hintOutcome = { kind: 'limit' };

      await store.takeHint();

      expect(store.hint()).toBeNull();
      expect(store.hintsRemaining()).toBe(0);
    });

    it("un refus « pas encore » ne change ni l'indice ni le stock, mais se dit", async () => {
      await startGame();
      api.hintOutcome = { kind: 'locked' };

      await store.takeHint();

      expect(store.hint()).toBeNull();
      expect(store.hintsRemaining()).toBe(2);
      expect(store.hintLoading()).toBe(false);
      expect(store.hintError()).toBe('locked');
    });

    it("un échec d'envoi se dit aussi, et un nouvel essai efface le message", async () => {
      await startGame();
      round.listenMore();
      api.hintOutcome = { kind: 'error' };
      await store.takeHint();
      expect(store.hintError()).toBe('error');

      api.hintOutcome = { kind: 'ok', hint: { level: 1, facts: [{ kind: 'decade', value: '1990' }] }, hintsRemaining: 1 };
      await store.takeHint();

      expect(store.hintError()).toBeNull();
      expect(store.hint()?.level).toBe(1);
    });

    it("le message d'erreur ne suit pas au morceau suivant", async () => {
      await startGame();
      api.hintOutcome = { kind: 'locked' };
      await store.takeHint();
      await store.submit(submissionOf(1));

      store.nextTrack();

      expect(store.hintError()).toBeNull();
    });

    it("à la reprise, l'indice déjà pris revient et le stock est celui du serveur", async () => {
      const hint = { level: 2, facts: [{ kind: 'artist_initials' as const, value: 'D. P.' }] };
      api.start = {
        kind: 'ok',
        session: SESSION({
          isResuming: true,
          currentTrack: { position: 1, listenedSeconds: 3, failedAttempts: 0, artistFound: false, titleFound: false, hint },
          hintsRemaining: 1,
        }),
      };

      await startGame();

      expect(store.hint()).toEqual(hint);
      expect(store.hintsRemaining()).toBe(1);
    });
  });
});

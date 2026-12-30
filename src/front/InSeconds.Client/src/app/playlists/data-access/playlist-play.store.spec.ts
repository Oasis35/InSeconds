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
import { PlaylistPlayStore } from './playlist-play.store';
import { FakePlaylistPlayApi, PLAY_ANSWER, PLAY_CHALLENGE, PLAY_STARTED, provideFakePlaylistPlayApi } from './testing/fake-playlist-play-api';
import { FakePlaylistsApi, provideFakePlaylistsApi } from './testing/fake-playlists-api';

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('PlaylistPlayStore', () => {
  let api: FakePlaylistPlayApi;
  let playlists: FakePlaylistsApi;
  let sounds: FakeSoundPort;
  let guests: number;
  let storage: MemoryStoragePort;
  let store: InstanceType<typeof PlaylistPlayStore>;
  let round: InstanceType<typeof TrackRoundStore>;

  beforeEach(() => {
    api = new FakePlaylistPlayApi();
    playlists = new FakePlaylistsApi();
    sounds = new FakeSoundPort();
    guests = 0;
    storage = new MemoryStoragePort();
    openPage();
  });

  /** La page qui s'ouvre, ou se recharge : des stores neufs, le même serveur et le même stockage de l'appareil. */
  function openPage(): void {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideFakePlaylistPlayApi(api), provideFakePlaylistsApi(playlists), provideFakeAudio(new FakeAudioPort()), provideFakeWaveform(new FakeWaveformPort()),
        { provide: SoundPort, useValue: sounds }, provideSoundsAvailable(),
        { provide: StoragePort, useValue: storage },
        { provide: SessionLoader, useValue: { ensureGuest: async () => { guests++; } } },
        TrackRoundStore, PlaylistPlayStore,
      ],
    });
    store = TestBed.inject(PlaylistPlayStore);
    round = TestBed.inject(TrackRoundStore);
  }

  const submissionOf = (position: number): RoundSubmission => ({ trackId: position, listenedSeconds: 1, wasExtended: false, artist: 'A', title: 'T' });

  it('lire le défi montre l\'arrivée sans rien écrire : ni identité ni partie', async () => {
    await store.load('ABCD2345');

    expect(store.phase()).toBe('arrival');
    expect(api.calls).toEqual(['view:ABCD2345']);
    expect(guests).toBe(0);
  });

  it('reprendre une partie déjà créée ouvre la manche sans appeler l\'API ni passer par l\'arrivée', async () => {
    store.resume(PLAY_CHALLENGE, PLAY_STARTED);

    expect(store.phase()).toBe('playing');
    expect(store.position()).toBe(1);
    expect(store.sessionId()).toBe(7);
    expect(api.calls.filter(c => c.startsWith('view:') || c.startsWith('start:'))).toEqual([]);
  });

  it('reprendre une partie déjà finie rend la fin', () => {
    store.resume(PLAY_CHALLENGE, { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2), PLAY_ANSWER(3)] });

    expect(store.phase()).toBe('ended');
  });

  it('un lien inconnu ou une lecture en échec ont chacun leur état', async () => {
    api.view = { kind: 'not_found' };
    await store.load('ZZZZ');
    expect(store.phase()).toBe('not_found');

    api.view = { kind: 'error' };
    await store.load('ZZZZ');
    expect(store.phase()).toBe('error');
  });

  it('« Jouer » crée l\'identité invitée, la partie, puis lance le premier morceau', async () => {
    await store.load('ABCD2345');
    await store.begin();

    expect(guests).toBe(1);
    expect(api.calls).toContain('start:ABCD2345');
    expect(store.phase()).toBe('playing');
    expect(store.currentIndex()).toBe(0);
    expect(round.trackId()).toBe(1);
  });

  it('« Abandonner » close la partie côté serveur et rend la fin avec ce qui était répondu ; un refus du serveur laisse la manche', async () => {
    await store.load('ABCD2345');
    await store.begin();
    api.abandon = false;
    expect(await store.abandon()).toBe(false);
    expect(store.phase()).toBe('playing');

    api.abandon = true;
    expect(await store.abandon()).toBe(true);
    expect(store.phase()).toBe('ended');
    expect(api.calls).toContain(`abandon:${PLAY_STARTED.sessionId}`);
  });

  it('un refus de Deezer ou du débit se dit sous « Jouer » : la page reste sur l\'arrivée', async () => {
    await store.load('ABCD2345');
    api.start = { kind: 'deezer_unavailable' };
    await store.begin();

    expect(store.phase()).toBe('arrival');
    expect(store.startFailure()).toBe('deezer_unavailable');
  });

  it('une partie déjà finie rend la fin avec ses points, sans manche', async () => {
    await store.load('ABCD2345');
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1), PLAY_ANSWER(2, 1000), PLAY_ANSWER(3, 400)] } };
    await store.begin();

    expect(store.phase()).toBe('ended');
    expect(store.totalScore()).toBe(2250);
  });

  it('la reprise relance le morceau en cours, plancher d\'écoute compris', async () => {
    await store.load('ABCD2345');
    api.start = { kind: 'ok', play: { ...PLAY_STARTED, nextPosition: 2, answers: [PLAY_ANSWER(1)], currentTrack: { position: 2, listenedSeconds: 3, failedAttempts: 0, artistFound: false, titleFound: false, hint: null } } };
    await store.begin();

    expect(store.currentIndex()).toBe(1);
    expect(round.trackId()).toBe(2);
    expect(round.chosenSeconds()).toBeGreaterThanOrEqual(3);
  });

  it('hors réseau, l\'écoute reste due : la partie reprise repart de ce palier et le dit au serveur (piège 35)', async () => {
    await store.load('ABCD2345');
    api.listeningDown = true;
    await store.begin();
    TestBed.tick();
    await flush();
    const [first, second] = round.steps();
    round.listenMore();
    TestBed.tick();
    await flush();
    expect(round.chosenSeconds()).toBe(second);

    api.listeningDown = false;
    openPage();
    api.calls.length = 0;
    await store.load('ABCD2345');
    await store.begin();
    TestBed.tick();
    await flush();

    expect(round.steps()[0]).toBe(second);
    expect(api.calls).toContain(`listening:7:1:${second}`);
    expect(first).toBeLessThan(second);
  });

  it.each([
    ['la réponse acceptée porte la durée', async () => { await store.submit(submissionOf(1)); }],
    ['la partie est abandonnée', async () => { await store.abandon(); }],
  ])('l\'écoute due ne reste pas sur l\'appareil quand %s', async (_, finish) => {
    await store.load('ABCD2345');
    api.listeningDown = true;
    await store.begin();
    TestBed.tick();
    await flush();
    expect(storage.get(listeningKey('playlists'))).not.toBeNull();

    await finish();

    expect(storage.get(listeningKey('playlists'))).toBeNull();
  });

  it('la réponse corrigée est révélée, compte au total et sonne ; « Morceau suivant » enchaîne puis finit', async () => {
    await store.load('ABCD2345');
    await store.begin();
    await store.submit(submissionOf(1));

    expect(store.roundResult()?.correctArtist).toBe('Daft Punk');
    expect(store.totalScore()).toBe(850);
    expect(sounds.played).toContain('correct');

    store.nextTrack();
    expect(store.currentIndex()).toBe(1);
    api.submit = { kind: 'answered', answered: PLAY_ANSWER(2), standing: null };
    await store.submit(submissionOf(2));
    store.nextTrack();
    api.submit = { kind: 'answered', answered: PLAY_ANSWER(3), standing: { rank: 2, total: 7 } };
    await store.submit(submissionOf(3));
    expect(store.isLastTrack()).toBe(true);
    store.nextTrack();

    expect(store.phase()).toBe('ended');
    expect(store.totalScore()).toBe(2550);
    expect(store.standing()).toEqual({ rank: 2, total: 7 });
  });

  it('une seconde tentative ne compte ni ne révèle rien : la manche rend la saisie', async () => {
    await store.load('ABCD2345');
    await store.begin();
    api.submit = { kind: 'retry', artistFound: true, titleFound: false };
    await store.submit(submissionOf(1));

    expect(store.roundResult()).toBeNull();
    expect(store.totalScore()).toBe(0);
  });

  it('un échec d\'envoi ne perd rien : le joueur reste sur le morceau pour réessayer (piège 32)', async () => {
    await store.load('ABCD2345');
    await store.begin();
    api.submit = new Error('réseau');
    await store.submit(submissionOf(1));
    await flush();

    expect(store.roundResult()).toBeNull();
    expect(store.phase()).toBe('playing');
  });

  describe('la fin de partie', () => {
    const playAll = async () => {
      await store.load('ABCD2345');
      await store.begin();
      for (const position of [1, 2, 3]) {
        api.submit = { kind: 'answered', answered: PLAY_ANSWER(position), standing: null };
        await store.submit(submissionOf(position));
        store.nextTrack();
      }
    };

    it('relit le lien à la fin d\'une partie de groupe : le classement avec les pseudos arrive une fois la partie terminée', async () => {
      const ranking = [{ pseudo: 'Léa', score: 2550, rank: 1, isMe: true }];
      api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, groupChallenge: { groupName: 'Les Bleus', memberCount: 5, playedCount: 2, ranking: null } } };
      await store.load('ABCD2345');
      await store.begin();
      api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, groupChallenge: { groupName: 'Les Bleus', memberCount: 5, playedCount: 3, ranking } } };
      for (const position of [1, 2, 3]) {
        api.submit = { kind: 'answered', answered: PLAY_ANSWER(position), standing: null };
        await store.submit(submissionOf(position));
        store.nextTrack();
      }

      await vi.waitFor(() => expect(store.challenge()?.groupChallenge?.ranking).toEqual(ranking));
    });

    describe('« Défier un groupe » du créateur', () => {
      const BLUES = { groupId: 7, name: 'Les Bleus', busy: false, proposed: false };

      const endedAsCreator = async () => {
        api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1)], canRedraw: true } };
        await store.load('ABCD2345');
        await store.begin();
      };

      it('lit les groupes du créateur une seule fois, en fin de partie', async () => {
        playlists.groupsOutcome = [BLUES];
        await endedAsCreator();

        await store.loadGroups();
        await store.loadGroups();

        expect(store.groups()).toEqual([BLUES]);
        expect(playlists.calls.filter(c => c.startsWith('groups:'))).toEqual(['groups:ABCD2345']);
      });

      it('ne lit rien pour un ami qui joue par le lien', async () => {
        await store.load('ABCD2345');
        await store.begin();

        await store.loadGroups();

        expect(playlists.calls.filter(c => c.startsWith('groups:'))).toEqual([]);
      });

      it('propose le défi au groupe et le marque lancé', async () => {
        playlists.groupsOutcome = [BLUES];
        await endedAsCreator();
        await store.loadGroups();

        await store.challengeGroup(7);

        expect(playlists.calls).toContain('challengeGroup:ABCD2345:7');
        expect(store.groups()).toEqual([{ ...BLUES, busy: true, proposed: true }]);
      });

      it('dit qu\'un groupe a déjà un défi en cours, et marque un échec', async () => {
        playlists.groupsOutcome = [BLUES];
        await endedAsCreator();
        await store.loadGroups();

        playlists.challengeGroupOutcome = { kind: 'group_challenge_active' };
        await store.challengeGroup(7);
        expect(store.groupSend()).toBe('busy');
        expect(store.groups()[0].busy).toBe(true);

        playlists.challengeGroupOutcome = { kind: 'error' };
        await store.challengeGroup(7);
        expect(store.groupSend()).toBe('failed');
      });
    });

    it('donne le maximum du défi, le mot du résultat et la fin tout juste jouée', async () => {
      await playAll();

      expect(store.phase()).toBe('ended');
      expect(store.maxScore()).toBe(3000);
      expect(store.verdict()).toBe('almostPerfect');
      expect(store.justFinished()).toBe(true);
      expect(store.answers().map(a => a.position)).toEqual([1, 2, 3]);
      expect(store.fastestFind()).toEqual({ artist: 'Daft Punk', seconds: 1 });
    });

    it('une partie rouverte déjà finie n\'a pas d\'entrée animée', async () => {
      api.start = { kind: 'ok', play: { ...PLAY_STARTED, isCompleted: true, nextPosition: 4, answers: [PLAY_ANSWER(1)], canRedraw: true } };
      await store.load('ABCD2345');
      await store.begin();

      expect(store.phase()).toBe('ended');
      expect(store.justFinished()).toBe(false);
      expect(store.canRedraw()).toBe(true);
    });
  });

  describe('« Tirer 5 autres »', () => {
    const creator = async () => {
      api.start = { kind: 'ok', play: { ...PLAY_STARTED, canRedraw: true } };
      await store.load('ABCD2345');
      await store.begin();
    };

    it('tire un nouveau défi puis lance sa partie tout de suite, sans repasser par l\'arrivée', async () => {
      await creator();
      playlists.outcomes = [{ kind: 'ok', challenge: { code: 'ZZZZ2345', title: 'Road trip été 2019', coverUrl: null, playableTracks: 42, seenTracks: 10, smallPlaylist: false, truncatedFrom: null, truncatedAt: null } }];
      api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, code: 'ZZZZ2345' } };
      api.calls.length = 0;

      await store.redraw();

      expect(playlists.calls).toEqual(['redraw:ABCD2345']);
      expect(api.calls).toEqual(['view:ZZZZ2345', 'start:ZZZZ2345']);
      expect(store.phase()).toBe('playing');
      expect(store.challenge()?.code).toBe('ZZZZ2345');
      expect(store.drawnCode()).toBe('ZZZZ2345');
      expect(store.totalScore()).toBe(0);
      expect(store.justFinished()).toBe(false);
    });

    it('une playlist qui repart en préparation le dit, sans lancer de partie', async () => {
      await creator();
      playlists.redrawQueued = true;

      await store.redraw();

      expect(store.redrawQueued()).toBe(true);
      expect(store.redrawing()).toBe(false);
      expect(store.redrawError()).toBeNull();
      expect(store.challenge()?.code).toBe('ABCD2345');
    });

    it('un refus se dit sur place et ne change rien au défi', async () => {
      await creator();
      playlists.outcomes = [{ kind: 'deezer_unavailable' }];

      await store.redraw();

      expect(store.redrawError()).toBe('errors.playlists.deezer_unavailable');
      expect(store.redrawing()).toBe(false);
      expect(store.challenge()?.code).toBe('ABCD2345');
      expect(store.phase()).toBe('playing');
    });

    it('un refus définitif dit sa raison, une erreur sans raison invite à réessayer', async () => {
      await creator();
      playlists.outcomes = [{ kind: 'apple_music_closed' }, { kind: 'error' }];

      await store.redraw();
      expect(store.redrawError()).toBe('errors.playlists.apple_music_closed');
      await store.redraw();
      expect(store.redrawError()).toBe('playlists.end.redrawFailed');
    });

    it('un défi tiré dont la lecture échoue n\'en fait pas tirer un deuxième au réessai', async () => {
      await creator();
      api.view = { kind: 'error' };
      await store.redraw();
      expect(store.redrawError()).toBe('playlists.end.redrawFailed');

      api.view = { kind: 'ok', challenge: { ...PLAY_CHALLENGE, code: 'ZZZZ2345' } };
      await store.redraw();

      expect(playlists.calls).toEqual(['redraw:ABCD2345']);
      expect(store.challenge()?.code).toBe('ZZZZ2345');
    });

    it('seul le créateur peut tirer 5 autres', async () => {
      await store.load('ABCD2345');
      await store.begin();

      await store.redraw();

      expect(playlists.calls).toEqual([]);
    });

    it('un deuxième clic pendant le tirage ne tire pas deux fois', async () => {
      await creator();
      let release: () => void = () => undefined;
      playlists.hold = new Promise<void>(resolve => { release = resolve; });

      const first = store.redraw();
      await store.redraw();
      release();
      await first;

      expect(playlists.calls).toEqual(['redraw:ABCD2345']);
    });
  });
});

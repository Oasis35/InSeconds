import { TestBed } from '@angular/core/testing';
import { SessionLoader } from '../../account/data-access/session-loader';
import { FakeAudioPort, provideFakeAudio } from '../../gameplay/data-access/testing/fake-audio.port';
import { FakeWaveformPort, provideFakeWaveform } from '../../gameplay/data-access/testing/fake-waveform.port';
import { TrackRoundStore } from '../../gameplay/data-access/track-round.store';
import { RoundSubmission } from '../../gameplay/domain/track-round';
import { provideSoundsAvailable } from '../../core/sound/sound-feature';
import { FakeSoundPort, SoundPort } from '../../core/sound/sound.port';
import { PlaylistPlayStore } from './playlist-play.store';
import { FakePlaylistPlayApi, PLAY_ANSWER, PLAY_STARTED, provideFakePlaylistPlayApi } from './testing/fake-playlist-play-api';

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe('PlaylistPlayStore', () => {
  let api: FakePlaylistPlayApi;
  let sounds: FakeSoundPort;
  let guests: number;
  let store: InstanceType<typeof PlaylistPlayStore>;
  let round: InstanceType<typeof TrackRoundStore>;

  beforeEach(() => {
    api = new FakePlaylistPlayApi();
    sounds = new FakeSoundPort();
    guests = 0;
    TestBed.configureTestingModule({
      providers: [
        provideFakePlaylistPlayApi(api), provideFakeAudio(new FakeAudioPort()), provideFakeWaveform(new FakeWaveformPort()),
        { provide: SoundPort, useValue: sounds }, provideSoundsAvailable(),
        { provide: SessionLoader, useValue: { ensureGuest: async () => { guests++; } } },
        TrackRoundStore, PlaylistPlayStore,
      ],
    });
    store = TestBed.inject(PlaylistPlayStore);
    round = TestBed.inject(TrackRoundStore);
  });

  const submissionOf = (position: number): RoundSubmission => ({ trackId: position, listenedSeconds: 1, wasExtended: false, artist: 'A', title: 'T' });

  it('lire le défi montre l\'arrivée sans rien écrire : ni identité ni partie', async () => {
    await store.load('ABCD2345');

    expect(store.phase()).toBe('arrival');
    expect(api.calls).toEqual(['view:ABCD2345']);
    expect(guests).toBe(0);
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

  it('la réponse corrigée est révélée, compte au total et sonne ; « Morceau suivant » enchaîne puis finit', async () => {
    await store.load('ABCD2345');
    await store.begin();
    await store.submit(submissionOf(1));

    expect(store.roundResult()?.correctArtist).toBe('Daft Punk');
    expect(store.totalScore()).toBe(850);
    expect(sounds.played).toContain('correct');

    store.nextTrack();
    expect(store.currentIndex()).toBe(1);
    api.submit = { kind: 'answered', answered: PLAY_ANSWER(2) };
    await store.submit(submissionOf(2));
    store.nextTrack();
    api.submit = { kind: 'answered', answered: PLAY_ANSWER(3) };
    await store.submit(submissionOf(3));
    expect(store.isLastTrack()).toBe(true);
    store.nextTrack();

    expect(store.phase()).toBe('ended');
    expect(store.totalScore()).toBe(2550);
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
});

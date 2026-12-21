import { TestBed } from '@angular/core/testing';
import { RoundConfig } from '../domain/track-round';
import { TrackRoundStore } from './track-round.store';
import { FakeAudioPort, provideFakeAudio } from './testing/fake-audio.port';
import { ClientErrorReport, ErrorReportingService } from '../../core/errors/error-reporting.service';
import { FakeWaveformPort, provideFakeWaveform } from './testing/fake-waveform.port';

const URL = 'https://cdn.example/extrait.mp3';
const NEXT = 'https://cdn.example/suivant.mp3';

const CONFIG: RoundConfig = {
  trackId: 7,
  previewUrl: URL,
  listen: { steps: [0.5, 1, 2, 5, 10], extendable: true },
};

describe('TrackRoundStore', () => {
  let audio: FakeAudioPort;
  let store: InstanceType<typeof TrackRoundStore>;

  beforeEach(() => {
    audio = new FakeAudioPort();
    TestBed.configureTestingModule({ providers: [provideFakeAudio(audio), provideFakeWaveform(new FakeWaveformPort()), TrackRoundStore] });
    store = TestBed.inject(TrackRoundStore);
  });

  /** Le lecteur annonce un état ; la manche le suit au prochain passage des effets. */
  function emit(state: Parameters<FakeAudioPort['emit']>[0], position?: number): void {
    audio.emit(state, position);
    TestBed.tick();
  }

  function listenedTo(seconds: number): void {
    store.start(CONFIG);
    emit('ready');
    while (store.chosenSeconds() < seconds) store.listenMore();
    emit('finished', seconds);
  }

  describe('démarrage', () => {
    it('lance l\'écoute toute seule au premier palier, en préchargeant le morceau suivant', () => {
      store.start(CONFIG, NEXT);

      expect(audio.calls).toEqual(['stop', `load ${URL} next ${NEXT}`, 'playUntil 0.5']);
      expect(store.phase()).toBe('loading');
      expect(store.chosenSeconds()).toBe(0.5);
      expect(store.showsInput()).toBe(true);
    });

    it('suit le lecteur : lecture, palier joué', () => {
      store.start(CONFIG);
      emit('playing');
      expect(store.phase()).toBe('playing');
      emit('finished', 0.5);
      expect(store.phase()).toBe('listened');
      expect(store.position()).toBe(0.5);
    });

    it('part du premier palier permis après une reprise', () => {
      store.start({ ...CONFIG, listenedFloor: 2 });
      expect(audio.calls).toContain('playUntil 2');
      expect(store.steps()).toEqual([2, 5, 10]);
    });

    it('un morceau sans extrait ne lance rien et se passe sans confirmation', () => {
      store.start({ ...CONFIG, previewUrl: null });
      expect(audio.calls).toEqual(['stop']);
      expect(store.phase()).toBe('no-preview');
      expect(store.skipUnplayable()).toMatchObject({ trackId: 7, listenedSeconds: 0, artist: null, title: null });
    });

    it('l\'écoute automatique n\'a lieu qu\'une fois : un retour du lecteur au repos ne la relance pas (pièges 33 et 44)', () => {
      store.start(CONFIG);
      emit('playing');
      store.listenMore();
      emit('finished', 1);
      audio.calls.length = 0;

      emit('idle');

      expect(audio.calls).toEqual([]);
      expect(store.phase()).toBe('listened');
      expect(store.chosenSeconds()).toBe(1);
    });

    it('un nouveau morceau remet la manche à zéro et coupe l\'ancien son', () => {
      listenedTo(2);
      audio.calls.length = 0;
      store.start({ ...CONFIG, trackId: 8 });

      expect(audio.calls[0]).toBe('stop');
      expect(store.chosenSeconds()).toBe(0.5);
      expect(store.wasExtended()).toBe(false);
    });
  });

  describe('écouter plus', () => {
    it('relance le lecteur au palier suivant et note la prolongation', () => {
      store.start(CONFIG);
      emit('playing');
      store.listenMore();

      expect(audio.calls.at(-1)).toBe('playUntil 1');
      expect(store.chosenSeconds()).toBe(1);
      expect(store.wasExtended()).toBe(true);
      expect(store.nextStep()).toBe(2);
    });

    it('suit le lecteur qui ne repart pas (extrait déjà joué jusqu\'au bout) : jamais bloquée « en lecture »', () => {
      listenedTo(1);
      expect(store.phase()).toBe('listened');
      store.listenMore(); // le faux lecteur reste `finished`, comme le vrai lecteur quand l'extrait est fini
      expect(audio.calls.at(-1)).toBe('playUntil 2');
      expect(store.phase()).toBe('listened');
    });

    it('après un palier joué, passe en lecture quand le lecteur repart', () => {
      listenedTo(1);
      store.listenMore();
      emit('playing');
      expect(store.phase()).toBe('playing');
    });

    it('marche pendant le chargement : le lecteur garde le dernier palier demandé (piège 40)', () => {
      store.start(CONFIG);
      store.listenMore();
      store.listenMore();

      expect(store.phase()).toBe('loading');
      expect(audio.calls.slice(-2)).toEqual(['playUntil 1', 'playUntil 2']);
      expect(store.wasExtended()).toBe(true);
    });

    it('s\'arrête au dernier palier', () => {
      listenedTo(10);
      audio.calls.length = 0;
      store.listenMore();
      expect(audio.calls).toEqual([]);
      expect(store.nextStep()).toBeNull();
    });

    it('n\'existe pas quand le mode ne permet pas de prolonger', () => {
      store.start({ ...CONFIG, listen: { steps: [10], extendable: false } });
      audio.calls.length = 0;
      store.listenMore();
      expect(audio.calls).toEqual([]);
      expect(store.nextStep()).toBeNull();
    });
  });

  describe('relecture', () => {
    it('rejoue le palier depuis le début sans effacer la prolongation (piège 40)', () => {
      listenedTo(1);
      store.replay();

      expect(audio.calls.at(-1)).toBe('replay 1');
      expect(store.wasExtended()).toBe(true);
    });

    it('pauseAudio coupe le son sans changer le palier, et ↺ rejoue (fenêtre « Quitter ? », #980)', () => {
      listenedTo(1);
      store.pauseAudio();

      expect(audio.calls.at(-1)).toBe('pause');
      expect(store.chosenSeconds()).toBe(1);
      store.replay();
      expect(audio.calls.at(-1)).toBe('replay 1');
    });

    it('ne fait rien pendant le chargement ni après une erreur', () => {
      store.start(CONFIG);
      audio.calls.length = 0;
      store.replay();
      emit('error');
      store.replay();
      expect(audio.calls).toEqual([]);
    });

    it('la touche lecture / pause du clavier fait comme ↺, jamais une fois la réponse envoyée (#519)', () => {
      listenedTo(1);
      audio.playPauseKey!();
      expect(audio.calls.at(-1)).toBe('replay 1');

      audio.calls.length = 0;
      store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });
      audio.playPauseKey!();
      expect(audio.calls).toEqual([]);
    });

    it('la touche est retirée quand la manche disparaît', () => {
      TestBed.resetTestingModule();
      expect(audio.playPauseKey).toBeNull();
    });
  });

  describe('erreur de lecture', () => {
    it('masque la saisie et propose de réessayer, sans jamais relancer seule (piège 33)', () => {
      store.start(CONFIG);
      emit('error');
      audio.calls.length = 0;

      expect(store.phase()).toBe('audio-error');
      expect(store.showsInput()).toBe(false);
      emit('idle');
      expect(store.phase()).toBe('audio-error');
      expect(audio.calls).toEqual([]);
    });

    it('« Réessayer » recharge l\'extrait et repart au palier choisi', () => {
      store.start(CONFIG, NEXT);
      store.listenMore();
      emit('error');
      audio.calls.length = 0;

      store.retryPlayback();

      expect(audio.calls).toEqual(['unlock', `load ${URL} next ${NEXT}`, 'playUntil 1']);
      expect(store.phase()).toBe('loading');
      expect(store.wasExtended()).toBe(true);
    });

    /** Premier échec, relance automatique depuis une adresse fraîche, puis second échec : « Réessayer » s'affiche. */
    async function failTwice(fresh: string | null): Promise<void> {
      audio.calls.length = 0;
      emit('error');
      await vi.waitFor(() => expect(audio.calls).toEqual([`load ${fresh ?? URL}`, 'playUntil 0.5']));
      emit('error');
      expect(store.phase()).toBe('audio-error');
    }

    it('un premier échec relance seul, une fois, depuis une adresse fraîche, sans rien montrer (piège 14)', async () => {
      const refresh = vi.fn(() => Promise.resolve('https://cdn.example/frais.mp3'));
      store.start({ ...CONFIG, refreshPreviewUrl: refresh });
      store.listenMore();
      audio.calls.length = 0;

      emit('error');
      // pas de « Réessayer » : la manche recharge déjà
      expect(store.phase()).toBe('loading');
      expect(store.showsInput()).toBe(true);
      await vi.waitFor(() => expect(audio.calls).toEqual(['load https://cdn.example/frais.mp3', 'playUntil 1']));
      expect(refresh).toHaveBeenCalledTimes(1);
      // hors d'un clic : pas de déverrouillage, le son l'a été au clic qui a lancé le morceau
      expect(audio.calls).not.toContain('unlock');
    });

    it('un second échec affiche « Réessayer », sans nouvelle relance seule (piège 33)', async () => {
      const refresh = vi.fn(() => Promise.resolve('https://cdn.example/frais.mp3'));
      store.start({ ...CONFIG, refreshPreviewUrl: refresh });
      await failTwice('https://cdn.example/frais.mp3');
      audio.calls.length = 0;

      emit('idle');
      await Promise.resolve();
      expect(store.phase()).toBe('audio-error');
      expect(audio.calls).toEqual([]);
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    it('la relance seule vaut pour chaque morceau', async () => {
      const refresh = vi.fn(() => Promise.resolve('https://cdn.example/frais.mp3'));
      store.start({ ...CONFIG, refreshPreviewUrl: refresh });
      await failTwice('https://cdn.example/frais.mp3');

      store.start({ ...CONFIG, trackId: 8, refreshPreviewUrl: refresh });
      emit('error');
      expect(store.phase()).toBe('loading');
      await vi.waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
    });

    describe('adresse signée par Deezer (piège 14)', () => {
      const signed = (id: string, secondsFromNow: number) =>
        `https://cdn.example/${id}.mp3?hdnea=exp=${Math.floor(Date.now() / 1000) + secondsFromNow}~acl=x~hmac=y`;
      const FRESH = 'https://cdn.example/frais.mp3';

      it('une adresse qui expire dans la minute est renouvelée avant d\'être jouée, sans rien montrer', async () => {
        const soon = signed('bientot', 30);
        const refresh = vi.fn(() => Promise.resolve(FRESH));

        store.start({ ...CONFIG, previewUrl: soon, refreshPreviewUrl: refresh });

        expect(audio.calls).not.toContain(`load ${soon}`);
        expect(store.phase()).toBe('loading');
        await vi.waitFor(() => expect(audio.calls).toContain(`load ${FRESH}`));
        expect(audio.calls).not.toContain(`load ${soon}`);
        expect(refresh).toHaveBeenCalledTimes(1);
      });

      it('une adresse encore longue est jouée telle quelle, sans rien redemander', () => {
        const longLived = signed('longue', 600);
        const refresh = vi.fn(() => Promise.resolve(FRESH));

        store.start({ ...CONFIG, previewUrl: longLived, refreshPreviewUrl: refresh });

        expect(audio.calls).toContain(`load ${longLived}`);
        expect(refresh).not.toHaveBeenCalled();
      });

      it('sans moyen de redemander une adresse, celle qui expire bientôt est jouée telle quelle', () => {
        const soon = signed('bientot', 30);

        store.start({ ...CONFIG, previewUrl: soon });

        expect(audio.calls).toContain(`load ${soon}`);
      });

      it('le renouvellement qui échoue garde l\'adresse et joue quand même', async () => {
        const soon = signed('bientot', 30);

        store.start({ ...CONFIG, previewUrl: soon, refreshPreviewUrl: () => Promise.reject(new Error('réseau')) });

        await vi.waitFor(() => expect(audio.calls).toContain(`load ${soon}`));
      });

      it('un morceau passé entre-temps n\'est pas lancé par un renouvellement tardif', async () => {
        let resolve!: (url: string) => void;
        store.start({ ...CONFIG, previewUrl: signed('bientot', 30), refreshPreviewUrl: () => new Promise<string>(r => (resolve = r)) });
        store.reset();
        audio.calls.length = 0;

        resolve(FRESH);
        await Promise.resolve();
        await Promise.resolve();

        expect(audio.calls).toEqual([]);
      });

      it('un échec sur une adresse périmée se relance seul jusqu\'à trois fois, puis affiche « Réessayer »', async () => {
        const expired = (n: number) => signed(`perimee${n}`, -60);
        let issued = 0;
        const refresh = vi.fn(() => Promise.resolve(expired(++issued)));
        const loads = () => audio.calls.filter(c => c.startsWith('load ')).length;

        store.start({ ...CONFIG, previewUrl: expired(0), refreshPreviewUrl: refresh });
        // la première redemande est celle d'avant le lancement : elle ne compte pas parmi les relances après échec
        await vi.waitFor(() => expect(loads()).toBe(1));
        for (let attempt = 1; attempt <= 3; attempt++) {
          emit('error');
          expect(store.phase()).toBe('loading');
          await vi.waitFor(() => expect(loads()).toBe(attempt + 1));
        }

        emit('error');

        expect(store.phase()).toBe('audio-error');
        expect(refresh).toHaveBeenCalledTimes(4);
      });

      it('un échec sur une adresse encore valable ne se relance qu\'une fois, la cause est inconnue (piège 33)', async () => {
        const refresh = vi.fn(() => Promise.resolve(signed('valable', 600)));
        store.start({ ...CONFIG, previewUrl: signed('valable', 600), refreshPreviewUrl: refresh });
        const loads = () => audio.calls.filter(c => c.startsWith('load ')).length;

        emit('error');
        await vi.waitFor(() => expect(loads()).toBe(2));
        emit('error');

        expect(store.phase()).toBe('audio-error');
        expect(refresh).toHaveBeenCalledTimes(1);
      });
    });

    it('« Réessayer » recharge depuis une adresse fraîche quand le mode sait la redemander (piège 14)', async () => {
      const refresh = vi.fn(() => Promise.resolve('https://cdn.example/frais.mp3'));
      store.start({ ...CONFIG, refreshPreviewUrl: refresh });
      await failTwice('https://cdn.example/frais.mp3');
      audio.calls.length = 0;

      store.retryPlayback();
      // le son est déverrouillé dans le clic, avant l'appel réseau (#313)
      expect(audio.calls).toEqual(['unlock']);
      expect(store.phase()).toBe('loading');

      // même adresse fraîche : rechargée telle quelle
      await vi.waitFor(() => expect(audio.calls).toEqual(['unlock', 'load https://cdn.example/frais.mp3', 'playUntil 0.5']));
      expect(refresh).toHaveBeenCalledTimes(2);
    });

    it('« Réessayer » garde l\'adresse quand la redemande échoue, et ne relance rien si la manche est finie entre-temps', async () => {
      store.start({ ...CONFIG, refreshPreviewUrl: () => Promise.reject(new Error('réseau')) });
      await failTwice(null);
      audio.calls.length = 0;
      store.retryPlayback();
      await vi.waitFor(() => expect(audio.calls).toEqual(['unlock', `load ${URL}`, 'playUntil 0.5']));

      let resolve!: (url: string) => void;
      store.start({ ...CONFIG, refreshPreviewUrl: () => new Promise<string>(r => (resolve = r)) });
      emit('error');
      store.reset();
      audio.calls.length = 0;
      resolve('https://cdn.example/frais.mp3');
      await Promise.resolve();
      await Promise.resolve();
      expect(audio.calls).toEqual([]);
    });

    it('un morceau qui n\'a plus d\'extrait (redemande à `null`) passe en « aperçu non disponible », sans recharger l\'adresse morte', async () => {
      const refresh = vi.fn(() => Promise.resolve<string | null>(null));
      store.start({ ...CONFIG, refreshPreviewUrl: refresh });
      store.listenMore();
      audio.calls.length = 0;

      emit('error');
      await vi.waitFor(() => expect(store.phase()).toBe('no-preview'));

      expect(audio.calls).toEqual(['stop']);
      expect(store.showsInput()).toBe(false);
      // le joueur passe le morceau sans confirmation, avec le palier déjà annoncé
      expect(store.skipUnplayable()).toMatchObject({ listenedSeconds: 1, wasExtended: true, artist: null, title: null });
    });

    it('« Réessayer » ne fait rien hors d\'un échec de lecture, pas même déverrouiller', () => {
      store.start(CONFIG);
      emit('ready');
      audio.calls.length = 0;

      store.retryPlayback();

      expect(audio.calls).toEqual([]);
    });

    it('« Passer » garde le palier déjà annoncé', () => {
      store.start(CONFIG);
      store.listenMore();
      emit('error');

      expect(store.skipUnplayable()).toMatchObject({ listenedSeconds: 1, wasExtended: true, artist: null, title: null });
    });
  });

  describe('réponse', () => {
    it('rend ce qu\'il faut envoyer : palier, prolongation, saisie', () => {
      listenedTo(2);
      const submission = store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });

      expect(submission).toEqual({ trackId: 7, listenedSeconds: 2, wasExtended: true, artist: 'Daft Punk', title: 'Get Lucky' });
      expect(store.phase()).toBe('submitting');
      expect(store.submission()).toEqual(submission);
    });

    it('une saisie vide demande confirmation et n\'envoie rien', () => {
      listenedTo(1);
      expect(store.submit({ artist: null, title: null })).toBeNull();
      expect(store.pendingConfirm()).toBe('empty');
      expect(store.confirm({ artist: null, title: null })).toMatchObject({ artist: null, title: null, listenedSeconds: 1 });
    });

    it('« Passer » : confirmation, puis réponse vide quelle que soit la saisie', () => {
      listenedTo(1);
      store.askSkip();
      expect(store.pendingConfirm()).toBe('skip');
      expect(store.confirm({ artist: 'Daft Punk', title: null })).toMatchObject({ artist: null, title: null });
    });

    it('annuler la confirmation la ferme', () => {
      listenedTo(1);
      store.askSkip();
      store.cancelConfirm();
      expect(store.pendingConfirm()).toBeNull();
      expect(store.phase()).toBe('listened');
    });

    it('un échec d\'envoi garde la saisie ; réessayer renvoie la même réponse', () => {
      listenedTo(1);
      const sent = store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });
      store.submissionFailed();

      expect(store.phase()).toBe('submit-error');
      expect(store.showsInput()).toBe(true);
      expect(store.retrySubmission()).toEqual(sent);
      expect(store.phase()).toBe('submitting');
    });

    it('une seconde tentative offerte pendant l\'écoute ne coupe pas le son : le palier va jusqu\'au bout', () => {
      store.start(CONFIG);
      emit('ready');
      store.listenMore();
      store.listenMore();
      emit('playing', 0.8);
      store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });
      audio.calls.length = 0;

      store.retryOffered({ artistFound: false, titleFound: false });
      TestBed.tick();

      expect(audio.calls).toEqual([]);
      expect(store.phase()).toBe('playing');
      expect(store.chosenSeconds()).toBe(2);
      expect(store.isRetry()).toBe(true);

      emit('finished', 2);
      expect(store.phase()).toBe('listened');
      expect(audio.calls).toEqual([]);
    });

    it('la seconde tentative garde ce qui était juste, un nouveau morceau l\'efface', () => {
      store.start(CONFIG);
      emit('playing', 0.2);
      store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });
      store.retryOffered({ artistFound: true, titleFound: false });

      expect(store.retryVerdict()).toEqual({ artistFound: true, titleFound: false });

      store.start({ ...CONFIG, trackId: 99 });
      expect(store.retryVerdict()).toBeNull();
    });

    it('le palier fini pendant l\'envoi : la seconde tentative rend la manche au repos, sans relancer le son', () => {
      store.start(CONFIG);
      emit('playing', 0.2);
      store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });
      emit('finished', 0.5);
      audio.calls.length = 0;

      store.retryOffered({ artistFound: false, titleFound: false });

      expect(store.phase()).toBe('listened');
      expect(audio.calls).toEqual([]);
    });

    it('révéler rejoue l\'extrait en entier', () => {
      listenedTo(1);
      store.submit({ artist: 'Daft Punk', title: 'Get Lucky' });
      store.reveal();

      expect(store.phase()).toBe('revealed');
      expect(audio.calls.at(-1)).toBe('playFull');
      expect(store.showsInput()).toBe(false);
    });

    it('ne rejoue rien après une erreur de lecture, ni pour un morceau sans extrait', () => {
      store.start(CONFIG);
      emit('error');
      store.skipUnplayable();
      audio.calls.length = 0;
      store.reveal();
      expect(audio.calls).toEqual([]);

      store.start({ ...CONFIG, previewUrl: null });
      store.skipUnplayable();
      audio.calls.length = 0;
      store.reveal();
      expect(audio.calls).toEqual([]);
    });
  });

  describe('fin de manche', () => {
    it('reset coupe le son et oublie le morceau', () => {
      listenedTo(1);
      store.reset();

      expect(audio.calls.at(-1)).toBe('stop');
      expect(store.phase()).toBeNull();
    });

    it('détruire le store coupe le son', () => {
      store.start(CONFIG);
      audio.calls.length = 0;
      TestBed.resetTestingModule();
      expect(audio.calls).toEqual(['stop']);
    });

    it('une adresse renouvelée après la destruction du store ne relance rien (issue 981)', async () => {
      const expired = `https://cdn.example/a.mp3?hdnea=exp=${Math.floor(Date.now() / 1000) - 60}~acl=/*~hmac=x`;
      let resolve!: (url: string) => void;
      store.start({ ...CONFIG, previewUrl: expired, refreshPreviewUrl: () => new Promise<string>(r => (resolve = r)) });
      TestBed.resetTestingModule();
      audio.calls.length = 0;

      resolve('https://cdn.example/fraiche.mp3');
      await Promise.resolve();
      await new Promise<void>(r => setTimeout(r));

      expect(audio.calls).toEqual([]);
    });
  });

  describe('forme de l\'extrait', () => {
    it('tant que la forme n\'est pas là : ni forme ni basses, la partie continue', () => {
      store.start(CONFIG);
      emit('playing', 0.3);
      expect(store.waveform()).toBeNull();
      expect(store.bass()).toBe(0);
    });

    it('n\'a pas de points en jeu sans barème', () => {
      store.start(CONFIG);
      expect(store.stake()).toBeNull();
    });

    it('donne les points en jeu du mode', () => {
      store.start({ ...CONFIG, listen: { ...CONFIG.listen, stake: seconds => seconds * 100 } });
      expect(store.stake()).toBe(50);
      store.listenMore();
      expect(store.stake()).toBe(100);
    });
  });
});

describe('TrackRoundStore et la forme de l\'extrait', () => {
  const WAVEFORM = { peaks: [0.2, 1], envelope: [0, 0.4, 0.9] };
  let audio: FakeAudioPort;
  let waveforms: FakeWaveformPort;
  let reports: ClientErrorReport[];
  let store: InstanceType<typeof TrackRoundStore>;

  beforeEach(() => {
    audio = new FakeAudioPort();
    waveforms = new FakeWaveformPort();
    reports = [];
    TestBed.configureTestingModule({
      providers: [
        provideFakeAudio(audio), provideFakeWaveform(waveforms), TrackRoundStore,
        { provide: ErrorReportingService, useValue: { report: (r: ClientErrorReport) => reports.push(r) } },
      ],
    });
    store = TestBed.inject(TrackRoundStore);
  });

  const emit = (state: Parameters<FakeAudioPort['emit']>[0], position?: number) => {
    audio.emit(state, position);
    TestBed.tick();
  };

  /** Un blob de l'API : 30 s, 6 barres et 60 valeurs de basses par seconde, la dernière barre de la fenêtre à fond. */
  const blob = () => {
    const bars = Array.from({ length: 180 }, (_, i) => (i >= 50 && i < 60 ? 255 : 40));
    const envelope = Array.from({ length: 1800 }, (_, i) => (i === 1 ? 255 : 0));
    return btoa(String.fromCharCode(1, 30, 6, 60, ...bars, ...envelope));
  };

  it('sans forme de l\'API, la calcule dès que le son démarre, une seule fois par morceau, sur l\'échelle du dernier palier', () => {
    store.start(CONFIG);
    emit('ready');
    expect(waveforms.calls).toEqual([]);
    emit('playing');
    emit('finished', 0.5);
    store.listenMore();
    emit('playing');
    emit('finished', 1);
    expect(waveforms.calls).toEqual([`load ${URL} 10`]);
  });

  it('un mode sans forme d\'onde côté serveur la calcule sans la remonter comme un repli', () => {
    store.start({ ...CONFIG, waveformInBrowser: true });
    emit('playing');
    expect(waveforms.calls).toEqual([`load ${URL} 10`]);
    expect(reports).toEqual([]);
  });

  it('remonte chaque repli en Warning, avec le morceau', () => {
    store.start(CONFIG);
    emit('playing');
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ source: 'js', level: 'warning' });
    expect(reports[0].message).toContain(`WaveformFallback: morceau ${CONFIG.trackId}`);
  });

  it('avec la forme de l\'API : dessinée dès le départ, rien n\'est calculé ni remonté', () => {
    store.start({ ...CONFIG, waveform: blob() });
    expect(store.waveform()?.peaks).toHaveLength(60);
    expect(store.waveform()?.peaks[59]).toBeCloseTo(1);
    emit('playing');
    emit('finished', 0.5);
    store.listenMore();
    emit('playing');
    expect(waveforms.calls).toEqual([]);
    expect(reports).toEqual([]);
  });

  it('un blob illisible (autre version) retombe sur le calcul du navigateur', () => {
    store.start({ ...CONFIG, waveform: btoa(String.fromCharCode(9, 30, 6, 60)) });
    expect(store.waveform()).toBeNull();
    emit('playing');
    expect(waveforms.calls).toEqual([`load ${URL} 10`]);
  });

  it('se redemande à la lecture suivante après un échec', async () => {
    store.start(CONFIG);
    emit('playing');
    await waveforms.resolve(null);
    emit('finished', 0.5);
    store.listenMore();
    emit('playing');
    expect(waveforms.calls).toHaveLength(2);
  });

  it('suit les basses de la position pendant la lecture, 0 à l\'arrêt', async () => {
    store.start(CONFIG);
    emit('playing');
    await waveforms.resolve(WAVEFORM);
    emit('playing', 1 / 60);
    expect(store.waveform()).toEqual(WAVEFORM);
    expect(store.bass()).toBe(0.4);
    emit('finished', 1);
    expect(store.bass()).toBe(0);
  });

  it('oublie une forme arrivée après le passage au morceau suivant', async () => {
    store.start(CONFIG);
    emit('playing');
    store.start({ ...CONFIG, trackId: 8 });
    await waveforms.resolve(WAVEFORM);
    expect(store.waveform()).toBeNull();
  });

  it('reset oublie la forme', async () => {
    store.start(CONFIG);
    emit('playing');
    await waveforms.resolve(WAVEFORM);
    store.reset();
    expect(store.waveform()).toBeNull();
  });
});

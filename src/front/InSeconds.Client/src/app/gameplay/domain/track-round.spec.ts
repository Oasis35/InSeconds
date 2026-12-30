import {
  RoundConfig, TrackRound, askSkip, beginListening, cancelConfirm, confirmPending,
  createRound, isAnswering, keepFound, keptStakeOf, listenMore, maxStep, nextStep, onAudio, previewWithdrawn, replacePreviewUrl, retryOffered, retryPlayback, retrySubmission, reveal, showsInput,
  skipUnplayable, stakeOf, submissionFailed, submitAnswer, timeUp,
} from './track-round';
import { stakeAt } from './stake';

const CONFIG: RoundConfig = {
  trackId: 7,
  previewUrl: 'https://cdn.example/extrait.mp3',
  listen: { steps: [0.5, 1, 2, 5, 10], extendable: true },
};

const round = (overrides: Partial<RoundConfig> = {}): TrackRound => createRound({ ...CONFIG, ...overrides });
const started = (overrides: Partial<RoundConfig> = {}): TrackRound => beginListening(round(overrides));
const playing = (r: TrackRound): TrackRound => onAudio(r, 'playing');
const listened = (r: TrackRound): TrackRound => onAudio(r, 'finished');
const answer = { artist: 'Daft Punk', title: 'Get Lucky' };

const NONE_FOUND = { artistFound: false, titleFound: false };

describe('createRound', () => {
  it('démarre à « ready » avec les paliers du mode', () => {
    const r = round();
    expect(r.phase).toBe('ready');
    expect(r.steps).toEqual([0.5, 1, 2, 5, 10]);
    expect(r.chosenSeconds).toBe(0);
    expect(r.extended).toBe(false);
  });

  it('trie les paliers et retire les doublons et les valeurs nulles', () => {
    expect(round({ listen: { steps: [2, 0, 1, 2], extendable: true } }).steps).toEqual([1, 2]);
  });

  it('retire les paliers sous le plancher d\'écoute (reprise, piège 35)', () => {
    expect(round({ listenedFloor: 2 }).steps).toEqual([2, 5, 10]);
    expect(round({ listenedFloor: 1.5 }).steps).toEqual([2, 5, 10]);
  });

  it.each([null, ''])('un morceau sans extrait (%j) est « no-preview »', previewUrl => {
    expect(round({ previewUrl }).phase).toBe('no-preview');
  });

  it('sans palier possible, la manche n\'est pas jouable', () => {
    expect(round({ listenedFloor: 11 }).phase).toBe('no-preview');
  });
});

describe('beginListening', () => {
  it('lance l\'écoute au premier palier', () => {
    const r = started();
    expect(r.phase).toBe('loading');
    expect(r.chosenSeconds).toBe(0.5);
    expect(r.autoStarted).toBe(true);
  });

  it('démarre au premier palier encore permis après une reprise', () => {
    expect(started({ listenedFloor: 2 }).chosenSeconds).toBe(2);
  });

  it('n\'a lieu qu\'une fois par morceau (piège 44)', () => {
    const r = started();
    expect(beginListening(r)).toBe(r);
    // même si le lecteur revenait au repos, la manche n'a pas à repartir du premier palier
    const resting: TrackRound = { ...listenMore(r), phase: 'ready' };
    expect(beginListening(resting)).toBe(resting);
    expect(resting.chosenSeconds).toBe(1);
  });

  it('ne fait rien sans extrait', () => {
    const r = round({ previewUrl: null });
    expect(beginListening(r)).toBe(r);
  });
});

describe('onAudio', () => {
  it('suit le lecteur : chargement, lecture, palier joué', () => {
    let r = started();
    r = playing(r);
    expect(r.phase).toBe('playing');
    r = listened(r);
    expect(r.phase).toBe('listened');
    expect(onAudio(r, 'loading').phase).toBe('loading');
  });

  it('un retour à « idle » ne change rien (jamais de relance silencieuse, pièges 33 et 44)', () => {
    const r = playing(started());
    expect(onAudio(r, 'idle')).toBe(r);
  });

  it('une erreur de lecture reste une erreur, même si le lecteur annonce autre chose ensuite', () => {
    const failed = onAudio(playing(started()), 'error');
    expect(failed.phase).toBe('audio-error');
    expect(onAudio(failed, 'playing')).toBe(failed);
    expect(onAudio(failed, 'idle')).toBe(failed);
    expect(onAudio(failed, 'finished')).toBe(failed);
  });

  it('ne touche pas une manche déjà répondue', () => {
    const r = submitAnswer(listened(started()), answer);
    expect(onAudio(r, 'error')).toBe(r);
  });

  it('ne touche pas une manche qui n\'a pas démarré', () => {
    const r = round();
    expect(onAudio(r, 'playing')).toBe(r);
  });
});

describe('listenMore', () => {
  it('passe au palier suivant et note la prolongation', () => {
    const r = listenMore(playing(started()));
    expect(r.chosenSeconds).toBe(1);
    expect(r.extended).toBe(true);
  });

  it('relance la lecture après un palier joué', () => {
    expect(listenMore(listened(started())).phase).toBe('playing');
  });

  it('marche pendant le chargement (piège 40)', () => {
    const r = listenMore(started());
    expect(r.phase).toBe('loading');
    expect(r.chosenSeconds).toBe(1);
    expect(r.extended).toBe(true);
  });

  it('peut se chaîner jusqu\'au dernier palier, puis s\'arrête', () => {
    let r = started();
    for (const expected of [1, 2, 5, 10]) {
      r = listenMore(r);
      expect(r.chosenSeconds).toBe(expected);
    }
    expect(nextStep(r)).toBeNull();
    expect(listenMore(r)).toBe(r);
  });

  it('est refusé quand le mode ne permet pas de prolonger', () => {
    const r = started({ listen: { steps: [10], extendable: false } });
    expect(nextStep(r)).toBeNull();
    expect(listenMore(r)).toBe(r);
  });

  it('est refusé hors écoute (erreur, réponse envoyée)', () => {
    const failed = onAudio(started(), 'error');
    expect(listenMore(failed)).toBe(failed);
    const sent = submitAnswer(listened(started()), answer);
    expect(listenMore(sent)).toBe(sent);
  });

  it('une relecture ne change pas l\'état : wasExtended reste vrai (piège 40)', () => {
    const r = listened(listenMore(playing(started())));
    // le lecteur rejoue le même palier : la manche ne voit qu'un nouveau « playing » puis « finished »
    const replayed = listened(playing(r));
    expect(replayed.extended).toBe(true);
    expect(replayed.chosenSeconds).toBe(1);
  });

  it('nextStep et maxStep suivent les paliers restants après une reprise', () => {
    const r = started({ listenedFloor: 2 });
    expect(nextStep(r)).toBe(5);
    expect(maxStep(r)).toBe(10);
  });
});

describe('replacePreviewUrl', () => {
  it('prend l\'adresse fraîche pendant le rechargement, jamais ailleurs', () => {
    const reloading = retryPlayback(onAudio(started(), 'error'));
    expect(replacePreviewUrl(reloading, 'https://cdn/frais.mp3').previewUrl).toBe('https://cdn/frais.mp3');
    const failed = onAudio(started(), 'error');
    expect(replacePreviewUrl(failed, 'https://cdn/frais.mp3')).toBe(failed);
    expect(replacePreviewUrl(reloading, '')).toBe(reloading);
  });
});

describe('previewWithdrawn', () => {
  it('passe le rechargement en « aperçu non disponible », sans adresse, et rien ailleurs', () => {
    const reloading = retryPlayback(onAudio(started(), 'error'));
    const withdrawn = previewWithdrawn(reloading);
    expect(withdrawn.phase).toBe('no-preview');
    expect(withdrawn.previewUrl).toBeNull();
    expect(skipUnplayable(withdrawn).phase).toBe('submitting');
    const failed = onAudio(started(), 'error');
    expect(previewWithdrawn(failed)).toBe(failed);
  });
});

describe('retryPlayback', () => {
  it('repart au palier choisi', () => {
    const failed = onAudio(listenMore(playing(started())), 'error');
    const r = retryPlayback(failed);
    expect(r.phase).toBe('loading');
    expect(r.chosenSeconds).toBe(1);
    expect(r.extended).toBe(true);
  });

  it('ne fait rien hors erreur de lecture', () => {
    const r = playing(started());
    expect(retryPlayback(r)).toBe(r);
  });
});

describe('points en jeu', () => {
  const stake = (seconds: number) => seconds * 100;

  it('appelle le calcul du mode au palier en cours', () => {
    const r = started({ listen: { steps: [0.5, 1], extendable: true, stake } });
    expect(stakeOf(r)).toBe(50);
    expect(stakeOf(listenMore(r))).toBe(100);
  });

  it('prend le premier palier tant que rien n\'est choisi', () => {
    expect(stakeOf(round({ listen: { steps: [0.5, 1], extendable: true, stake } }))).toBe(50);
  });

  it('est `null` quand le mode n\'a pas de points en jeu (Runs)', () => {
    expect(stakeOf(started())).toBeNull();
  });
});

describe('réponse', () => {
  it('envoie le palier écouté, la prolongation et la saisie', () => {
    const r = submitAnswer(listenMore(listened(started())), answer);
    expect(r.phase).toBe('submitting');
    expect(r.submission).toEqual({ trackId: 7, listenedSeconds: 1, wasExtended: true, ...answer });
  });

  it('une réponse vide demande d\'abord confirmation', () => {
    const r = submitAnswer(listened(started()), { artist: null, title: null });
    expect(r.confirm).toBe('empty');
    expect(r.phase).toBe('listened');
    expect(r.submission).toBeNull();
  });

  it('confirmer une réponse vide l\'envoie', () => {
    const asked = submitAnswer(listened(started()), { artist: null, title: null });
    const r = confirmPending(asked, { artist: null, title: null });
    expect(r.phase).toBe('submitting');
    expect(r.submission).toMatchObject({ artist: null, title: null, listenedSeconds: 0.5 });
    expect(r.confirm).toBeNull();
  });

  it('« Passer » demande confirmation, puis envoie une réponse vide même si une saisie existe', () => {
    const asked = askSkip(playing(started()));
    expect(asked.confirm).toBe('skip');
    const r = confirmPending(asked, answer);
    expect(r.submission).toMatchObject({ artist: null, title: null, listenedSeconds: 0.5 });
  });

  it('annuler la confirmation la ferme', () => {
    const asked = askSkip(playing(started()));
    expect(cancelConfirm(asked).confirm).toBeNull();
    expect(cancelConfirm(asked).phase).toBe('playing');
  });

  it('le temps écoulé envoie la saisie telle quelle, sans confirmation, même vide ou avec une confirmation ouverte', () => {
    expect(timeUp(playing(started()), answer).submission).toMatchObject(answer);
    const empty = timeUp(listened(started()), { artist: null, title: null });
    expect(empty.phase).toBe('submitting');
    expect(empty.confirm).toBeNull();
    expect(timeUp(askSkip(playing(started())), answer).submission).toMatchObject(answer);
  });

  it("le temps écoulé n'envoie rien pendant une erreur de lecture : le joueur a « Réessayer / Passer »", () => {
    const failed = onAudio(started(), 'error');
    expect(failed.phase).toBe('audio-error');
    expect(timeUp(failed, answer)).toBe(failed);
  });

  it('le temps écoulé ne renvoie rien une fois la réponse partie', () => {
    const sent = submitAnswer(playing(started()), answer);
    expect(timeUp(sent, { artist: null, title: null })).toBe(sent);
    expect(timeUp(reveal(sent), answer).phase).toBe('revealed');
  });

  it('confirmer sans rien à confirmer ne fait rien', () => {
    const r = playing(started());
    expect(confirmPending(r, answer)).toBe(r);
  });

  it('la saisie est possible dès le chargement du son', () => {
    expect(showsInput(started())).toBe(true);
    expect(isAnswering(started())).toBe(true);
    expect(submitAnswer(started(), answer).phase).toBe('submitting');
  });

  it('pas de saisie avant le démarrage, sans extrait ou après une erreur de lecture', () => {
    expect(showsInput(round())).toBe(false);
    expect(showsInput(round({ previewUrl: null }))).toBe(false);
    expect(showsInput(onAudio(started(), 'error'))).toBe(false);
    expect(submitAnswer(round(), answer).phase).toBe('ready');
  });

  it('une réponse envoyée ne peut pas être renvoyée deux fois', () => {
    const sent = submitAnswer(listened(started()), answer);
    expect(submitAnswer(sent, { artist: 'X', title: 'Y' })).toBe(sent);
  });
});

describe('passer un morceau injouable', () => {
  it('sans extrait : réponse vide au palier 0, sans confirmation', () => {
    const r = skipUnplayable(round({ previewUrl: null }));
    expect(r.phase).toBe('submitting');
    expect(r.submission).toEqual({ trackId: 7, listenedSeconds: 0, wasExtended: false, artist: null, title: null });
  });

  it('après un échec de lecture : garde le palier déjà annoncé au serveur (il refuserait moins)', () => {
    const failed = onAudio(listenMore(started()), 'error');
    expect(skipUnplayable(failed).submission).toMatchObject({ listenedSeconds: 1, wasExtended: true });
  });

  it('ne s\'applique pas à une manche jouable', () => {
    const r = playing(started());
    expect(skipUnplayable(r)).toBe(r);
  });
});

describe('envoi et révélation', () => {
  it('un échec d\'envoi garde la réponse et permet de réessayer', () => {
    const sent = submitAnswer(listened(started()), answer);
    const failed = submissionFailed(sent);
    expect(failed.phase).toBe('submit-error');
    expect(failed.submission).toEqual(sent.submission);
    expect(showsInput(failed)).toBe(true);
    const retried = retrySubmission(failed);
    expect(retried.phase).toBe('submitting');
    expect(retried.submission).toEqual(sent.submission);
  });

  it('le serveur répond : la réponse est révélée', () => {
    const r = reveal(submitAnswer(listened(started()), answer));
    expect(r.phase).toBe('revealed');
    expect(showsInput(r)).toBe(false);
  });

  it('ne se révèle pas sans envoi, ni deux fois', () => {
    const r = listened(started());
    expect(reveal(r)).toBe(r);
    const revealed = reveal(submitAnswer(r, answer));
    expect(reveal(revealed)).toBe(revealed);
  });

  it('réessayer sans échec ne fait rien', () => {
    const r = submitAnswer(listened(started()), answer);
    expect(retrySubmission(r)).toBe(r);
    expect(submissionFailed(listened(started())).phase).toBe('listened');
  });

  describe('la seconde tentative', () => {
    it('une reprise à la seconde tentative garde ce qui était juste, pas un premier essai', () => {
      const verdict = { artistFound: true, titleFound: false };
      const base = { trackId: 1, previewUrl: 'u', listen: { steps: [0.5, 1], extendable: true } };

      expect(createRound({ ...base, failedAttempts: 1, retryVerdict: verdict }).lastVerdict).toEqual(verdict);
      expect(createRound({ ...base, failedAttempts: 0, retryVerdict: verdict }).lastVerdict).toBeNull();
    });

    const stake = (_seconds: number, isRetry: boolean) => (isRetry ? 700 : 1000);

    it('une réponse refusée sans être comptée rend la saisie, au même palier, sans rien envoyer de plus', () => {
      const sent = submitAnswer(listened(started({ listen: { steps: [0.5, 1], extendable: true } })), answer);

      const again = retryOffered(sent, 'finished', NONE_FOUND);

      expect(again.phase).toBe('listened');
      expect(again.failedAttempts).toBe(1);
      expect(again.retryOffers).toBe(1);
      expect(again.lastVerdict).toEqual(NONE_FOUND);
      expect(again.submission).toBeNull();
      expect(again.chosenSeconds).toBe(0.5);
      expect(showsInput(again)).toBe(true);
    });

    it('la saisie revient en lecture si le son joue encore', () => {
      expect(retryOffered(submitAnswer(playing(started()), answer), 'playing', NONE_FOUND).phase).toBe('playing');
    });

    it('ne fait rien hors d\'un envoi', () => {
      const r = listened(started());
      expect(retryOffered(r, 'finished', NONE_FOUND)).toBe(r);
    });

    it('les points en jeu passent au prix de la seconde tentative, le palier choisi inchangé', () => {
      const first = listened(started({ listen: { steps: [0.5, 1], extendable: true, stake } }));
      expect(stakeOf(first)).toBe(1000);

      const second = retryOffered(submitAnswer(first, answer), 'finished', NONE_FOUND);

      expect(stakeOf(second)).toBe(700);
    });

    it('une reprise repart à la seconde tentative, sans faire trembler le champ', () => {
      const r = round({ failedAttempts: 1 });
      expect(r.failedAttempts).toBe(1);
      expect(r.retryOffers).toBe(0);
    });

    it('l\'écoute plus loin reste possible, au prix du dernier palier', () => {
      const second = retryOffered(submitAnswer(listened(started({ listen: { steps: [0.5, 1, 2], extendable: true, stake } })), answer), 'finished', NONE_FOUND);
      expect(nextStep(second)).toBe(1);
      expect(listenMore(second).chosenSeconds).toBe(1);
    });
  });
});

describe('garder sa réponse', () => {
  const stake = (seconds: number, isRetry: boolean, found?: { artistFound: boolean; titleFound: boolean }) =>
    stakeAt({ durationScores: [{ seconds: 0.5, score: 1000 }, { seconds: 1, score: 850 }], retryScorePercent: 70 }, seconds, isRetry, found);
  const refused = (verdict: { artistFound: boolean; titleFound: boolean }) =>
    retryOffered(submitAnswer(listened(started({ listen: { steps: [0.5, 1], extendable: true, stake } })), answer), 'finished', verdict);

  it('offre les points du premier essai, sans la réduction, même après une plus longue écoute', () => {
    const second = refused({ artistFound: true, titleFound: false });
    expect(keptStakeOf(second)).toBe(500);
    expect(keptStakeOf(listenMore(second))).toBe(500);
  });

  it('reste offert quand la lecture est devenue impossible', () => {
    const broken = onAudio(listenMore(refused({ artistFound: true, titleFound: false })), 'error');
    expect(broken.phase).toBe('audio-error');
    expect(keepFound(broken).submission?.keepFound).toBe(true);
  });

  it('envoie une réponse sans saisie, marquée à garder', () => {
    expect(keepFound(refused({ artistFound: false, titleFound: true })).submission)
      .toEqual({ trackId: 7, listenedSeconds: 0.5, wasExtended: false, artist: null, title: null, keepFound: true });
  });

  it('n\'est pas offert sans rien de trouvé, ni avant une tentative ratée', () => {
    expect(keptStakeOf(refused({ artistFound: false, titleFound: false }))).toBeNull();
    const first = listened(started({ listen: { steps: [0.5], extendable: false, stake } }));
    expect(keptStakeOf(first)).toBeNull();
    expect(keepFound(first)).toBe(first);
  });
});

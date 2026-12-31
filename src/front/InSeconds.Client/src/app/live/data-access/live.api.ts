import { Injectable, inject } from '@angular/core';
import { Observable, firstValueFrom, timeout } from 'rxjs';
import { LiveClient, LiveRiderResponse, LiveStandingResponse, LiveStateResponse, LiveStopResponse } from '../../api/live/api.generated';
import { toAppError } from '../../core/errors/app-error';
import { retrySubmission } from '../../core/errors/retry-submission';
import { HintFactKind } from '../../gameplay/domain/hint';
import { RoundSubmission } from '../../gameplay/domain/track-round';
import { LiveStanding, LiveStandings } from '../domain/live-standings';
import { LivePhase, LivePlayer, LiveState, LiveReaction, LiveStop, LiveVote, asReaction, asVote } from '../domain/live-state';

/** Une relecture restée sans réponse (veille, changement de réseau) est abandonnée : la suivante doit partir, c'est elle qui dit la présence. */
export const STATE_TIMEOUT_MS = 5000;

/** L'état du train, ou pourquoi on ne l'a pas : mode fermé, joueur sans le droit testeur, demande refusée (morceau fini, déjà répondu), panne. */
export type LiveOutcome =
  | { readonly kind: 'ok'; readonly state: LiveState }
  | { readonly kind: 'closed' | 'not_allowed' | 'refused' | 'error' };

/** Ce que donne la demande d'un indice : l'état, indice compris, ou pourquoi il n'y en a pas. */
export type LiveHintOutcome =
  | { readonly kind: 'ok'; readonly state: LiveState }
  | { readonly kind: 'locked' | 'limit' | 'error' };

/** Ce que l'accueil sait du live. */
export interface LiveEntry {
  readonly open: boolean;
  /** Combien d'autres vrais joueurs y sont, amis compris. */
  readonly players: number;
  /** Les pseudos de ses amis de groupe qui y jouent. */
  readonly friends: readonly string[];
}

/** Adaptateur de l'API du live : seule porte d'entrée vers le client généré ; il rend des types du domaine et des promesses qui n'échouent pas. */
@Injectable()
export class LiveApi {
  private readonly client = inject(LiveClient);

  /** Le bouton de l'accueil : le mode est-il ouvert, et combien d'autres y jouent. Une coupure passagère est retentée, une panne qui dure le laisse caché. */
  async access(): Promise<LiveEntry> {
    try {
      const { open, players, friends } = await firstValueFrom(this.client.getLiveAccess().pipe(retrySubmission()));
      return { open, players, friends };
    } catch {
      return { open: false, players: 0, friends: [] };
    }
  }

  state(): Promise<LiveOutcome> {
    return this.outcome(this.client.getLive().pipe(timeout(STATE_TIMEOUT_MS)));
  }

  /** Son meilleur total, gardé avec le compte ; `null` sans record, ou si la lecture échoue (l'écran s'en passe). */
  async record(): Promise<number | null> {
    try {
      return (await firstValueFrom(this.client.getLiveRecord().pipe(retrySubmission()))).score ?? null;
    } catch {
      return null;
    }
  }

  /** Les classements de fin de partie ; `null` si la lecture échoue. */
  async standings(): Promise<LiveStandings | null> {
    try {
      const { group, everyone } = await firstValueFrom(this.client.getLiveStandings().pipe(timeout(STATE_TIMEOUT_MS), retrySubmission()));
      return {
        group: group ? { name: group.name, waiting: group.waiting, rows: group.rows.map(toStanding), own: group.own ? toStanding(group.own) : null } : null,
        everyone: everyone ? { today: everyone.today, players: everyone.players, rows: everyone.rows.map(toStanding), own: everyone.own ? toStanding(everyone.own) : null } : null,
      };
    } catch {
      return null;
    }
  }

  board(): Promise<LiveOutcome> {
    return this.outcome(this.client.boardLive().pipe(timeout(STATE_TIMEOUT_MS)));
  }

  /** Sans nouvelle tentative : redemandé, le serveur rend le même indice sans entamer le stock. */
  async hint(stopNumber: number): Promise<LiveHintOutcome> {
    try {
      return { kind: 'ok', state: toState(await firstValueFrom(this.client.hintLive({ stopNumber }).pipe(timeout(STATE_TIMEOUT_MS)))) };
    } catch (error) {
      const { code } = await toAppError(error);
      if (code === 'live.hint_locked') return { kind: 'locked' };
      return { kind: code === 'live.hint_limit_reached' ? 'limit' : 'error' };
    }
  }

  /** Sans nouvelle tentative : une réaction perdue se renvoie d'un toucher. */
  react(stopNumber: number, reaction: LiveReaction): Promise<LiveOutcome> {
    return this.outcome(this.client.reactLive({ stopNumber, reaction }).pipe(timeout(STATE_TIMEOUT_MS)));
  }

  /** Sans nouvelle tentative, comme une réaction. */
  vote(stopNumber: number, vote: LiveVote): Promise<LiveOutcome> {
    return this.outcome(this.client.voteLive({ stopNumber, vote }).pipe(timeout(STATE_TIMEOUT_MS)));
  }

  /** Une coupure réseau ou une erreur serveur est retentée ; un refus applicatif (4xx) remonte tout de suite. */
  answer(submission: RoundSubmission): Promise<LiveOutcome> {
    const body = {
      stopNumber: submission.trackId, listenedSeconds: submission.listenedSeconds, artist: submission.artist ?? undefined, title: submission.title ?? undefined,
    };
    return this.outcome(this.client.answerLive(body).pipe(retrySubmission()));
  }

  /** Pose le palier écouté : le serveur en fait le plancher (piège 35). */
  async listened(stopNumber: number, listenedSeconds: number): Promise<void> {
    await firstValueFrom(this.client.listenLive({ stopNumber, listenedSeconds }));
  }

  /** Descendre ; un échec est sans conséquence (le serveur n'attend plus un absent après quelques secondes). */
  async leave(): Promise<void> {
    try {
      await firstValueFrom(this.client.leaveLive());
    } catch {
      // Rien à dire au joueur : il est parti.
    }
  }

  private async outcome(request: Observable<LiveStateResponse>): Promise<LiveOutcome> {
    try {
      return { kind: 'ok', state: toState(await firstValueFrom(request)) };
    } catch (error) {
      const { code, status } = await toAppError(error);
      if (code === 'live.closed') return { kind: 'closed' };
      if (status === 401 || status === 403) return { kind: 'not_allowed' };
      return { kind: code?.startsWith('live.') ? 'refused' : 'error' };
    }
  }
}

export function toState(response: LiveStateResponse): LiveState {
  const { trip } = response;
  return {
    phase: response.phase as LivePhase,
    aboard: response.aboard,
    nextInSeconds: response.nextInSeconds ?? null,
    pauseSeconds: response.pauseSeconds,
    waitingForOthers: response.waitingForOthers,
    stop: response.stop ? toStop(response.stop) : null,
    trip: trip
      ? {
          length: trip.length, totalScore: trip.totalScore, completed: trip.completed,
          averageAnswerSeconds: trip.averageAnswerSeconds ?? null, averageWaitSeconds: trip.averageWaitSeconds ?? null, recordBefore: trip.recordBefore ?? null,
          stops: trip.stops.map(s => ({ stopNumber: s.stopNumber, artistCorrect: s.artistCorrect, titleCorrect: s.titleCorrect, score: s.score })),
        }
      : null,
    durationScores: response.durations.map(d => ({ seconds: d.seconds, score: d.score })),
    push: response.push,
    sequence: response.sequence,
    riders: response.riders.map(toPlayer),
    hints: { perTrip: response.hints.perTrip, remaining: response.hints.remaining, unlockSeconds: response.hints.unlockSeconds },
  };
}

const toStanding = ({ rank, pseudo, you, friend, score }: LiveStandingResponse): LiveStanding => ({ rank, pseudo, you, friend, score });

const toPlayer = ({ pseudo, friend }: LiveRiderResponse): LivePlayer => ({ pseudo, friend });

function toStop(stop: LiveStopResponse): LiveStop {
  const { reveal } = stop;
  return {
    number: stop.number, remainingSeconds: stop.remainingSeconds, totalSeconds: stop.totalSeconds, playing: stop.playing, previewUrl: stop.previewUrl ?? null, waveform: stop.waveform ?? null,
    listenedSeconds: stop.listenedSeconds,
    reveal: reveal
      ? {
          artistCorrect: reveal.artistCorrect, titleCorrect: reveal.titleCorrect, score: reveal.score, listenedSeconds: reveal.listenedSeconds,
          answered: reveal.answered, correctArtist: reveal.correctArtist, correctTitle: reveal.correctTitle, coverUrl: reveal.coverUrl ?? null,
          deezerTrackId: reveal.deezerTrackId,
        }
      : null,
    players: stop.players,
    others: stop.others.map(o => ({
      pseudo: o.pseudo, friend: o.friend, done: o.done, artistCorrect: o.artistCorrect, titleCorrect: o.titleCorrect, score: o.score, listenedSeconds: o.listenedSeconds, reaction: asReaction(o.reaction),
    })),
    answered: stop.answered.map(toPlayer),
    board: stop.board.map(({ pseudo, friend, answered, points, since }) => ({ pseudo, friend, answered, points, since })),
    reaction: asReaction(stop.reaction),
    sent: stop.sent,
    vote: asVote(stop.vote),
    hint: stop.hint ? { level: stop.hint.level, facts: stop.hint.facts.map(f => ({ kind: f.kind as HintFactKind, value: f.value })) } : null,
  };
}

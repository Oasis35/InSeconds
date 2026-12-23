import { Injectable, inject } from '@angular/core';
import { firstValueFrom, retry, throwError, timer } from 'rxjs';
import { LiveClient, LiveStateResponse, LiveStopResponse } from '../../api/live/api.generated';
import { toAppError } from '../../core/errors/app-error';
import { RoundSubmission } from '../../gameplay/domain/track-round';
import { LivePhase, LiveState, LiveStop } from '../domain/live-state';

/** Combien de fois on renvoie une réponse que le réseau ou le serveur ont fait échouer (piège 32), et l'attente entre deux essais. */
const SUBMIT_RETRIES = 2;
const SUBMIT_RETRY_DELAY_MS = 1000;

/** L'état du train, ou pourquoi on ne l'a pas : mode fermé, joueur sans le droit testeur, demande refusée (morceau fini, déjà répondu), panne. */
export type LiveOutcome =
  | { readonly kind: 'ok'; readonly state: LiveState }
  | { readonly kind: 'closed' | 'not_allowed' | 'refused' | 'error' };

/** Adaptateur de l'API du live : seule porte d'entrée vers le client généré ; il rend des types du domaine et des promesses qui n'échouent pas. */
@Injectable()
export class LiveApi {
  private readonly client = inject(LiveClient);

  /** Le bouton de l'accueil peut-il s'afficher ? Une panne le laisse caché. */
  async isOpen(): Promise<boolean> {
    try {
      return (await firstValueFrom(this.client.getLiveAccess())).open;
    } catch {
      return false;
    }
  }

  state(): Promise<LiveOutcome> {
    return this.outcome(() => firstValueFrom(this.client.getLive()));
  }

  board(): Promise<LiveOutcome> {
    return this.outcome(() => firstValueFrom(this.client.boardLive()));
  }

  /** Une coupure réseau ou une erreur serveur est retentée ; un refus applicatif (4xx) remonte tout de suite. */
  answer(submission: RoundSubmission): Promise<LiveOutcome> {
    const body = {
      stopNumber: submission.trackId, listenedSeconds: submission.listenedSeconds, artist: submission.artist ?? undefined, title: submission.title ?? undefined,
    };
    return this.outcome(() => firstValueFrom(this.client.answerLive(body).pipe(
      retry({ count: SUBMIT_RETRIES, delay: error => (isRetryable(error) ? timer(SUBMIT_RETRY_DELAY_MS) : throwError(() => error)) }),
    )));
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

  private async outcome(call: () => Promise<LiveStateResponse>): Promise<LiveOutcome> {
    try {
      return { kind: 'ok', state: toState(await call()) };
    } catch (error) {
      const { code, status } = await toAppError(error);
      if (code === 'live.closed') return { kind: 'closed' };
      if (status === 401 || status === 403) return { kind: 'not_allowed' };
      return { kind: code?.startsWith('live.') ? 'refused' : 'error' };
    }
  }
}

function isRetryable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status >= 500);
}

function toState(response: LiveStateResponse): LiveState {
  const { trip } = response;
  return {
    phase: response.phase as LivePhase,
    aboard: response.aboard,
    nextInSeconds: response.nextInSeconds ?? null,
    waitingForOthers: response.waitingForOthers,
    stop: response.stop ? toStop(response.stop) : null,
    trip: trip
      ? {
          length: trip.length, totalScore: trip.totalScore, completed: trip.completed,
          stops: trip.stops.map(s => ({ stopNumber: s.stopNumber, artistCorrect: s.artistCorrect, titleCorrect: s.titleCorrect, score: s.score })),
        }
      : null,
    durationScores: response.durations.map(d => ({ seconds: d.seconds, score: d.score })),
  };
}

function toStop(stop: LiveStopResponse): LiveStop {
  const { reveal } = stop;
  return {
    number: stop.number, remainingSeconds: stop.remainingSeconds, playing: stop.playing, previewUrl: stop.previewUrl ?? null, waveform: stop.waveform ?? null,
    listenedSeconds: stop.listenedSeconds,
    reveal: reveal
      ? {
          artistCorrect: reveal.artistCorrect, titleCorrect: reveal.titleCorrect, score: reveal.score, listenedSeconds: reveal.listenedSeconds,
          answered: reveal.answered, correctArtist: reveal.correctArtist, correctTitle: reveal.correctTitle, coverUrl: reveal.coverUrl ?? null,
          deezerTrackId: reveal.deezerTrackId,
        }
      : null,
  };
}

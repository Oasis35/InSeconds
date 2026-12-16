import { Injectable, inject } from '@angular/core';
import { firstValueFrom, retry, throwError, timer } from 'rxjs';
import {
  PlaylistAnswerResponse, PlaylistChallengeView, PlaylistHintResponse, PlaylistsClient, ResumedPlaylistAnswer, StartPlaylistSessionResponse,
} from '../../api/playlists/api.generated';
import { toAppError } from '../../core/errors/app-error';
import { HintFactKind, HintOutcome, RoundHint } from '../../gameplay/domain/hint';
import { RoundSubmission } from '../../gameplay/domain/track-round';
import { LinkStanding, PlayAnswer, PlayChallenge, StartedPlay } from '../domain/play';

const CHALLENGE_NOT_FOUND = 'playlists.challenge_not_found';
const DEEZER_UNAVAILABLE = 'playlists.deezer_unavailable';
const HINT_LOCKED = 'playlists.hint_locked';
const HINT_LIMIT_REACHED = 'playlists.hint_limit_reached';

/** Combien de fois on renvoie une réponse que le réseau ou le serveur ont fait échouer (piège 32), et l'attente entre deux essais. */
const SUBMIT_RETRIES = 2;
const SUBMIT_RETRY_DELAY_MS = 1000;

/** Lire le défi : trouvé, introuvable (lien erroné ou défi supprimé) ou en erreur. */
export type ViewOutcome = { readonly kind: 'ok'; readonly challenge: PlayChallenge } | { readonly kind: 'not_found' } | { readonly kind: 'error' };

/** Démarrer ou reprendre la partie : réussi, refusé pour une raison connue, ou en erreur. */
export type StartOutcome =
  | { readonly kind: 'ok'; readonly play: StartedPlay }
  | { readonly kind: 'not_found' | 'deezer_unavailable' | 'too_many_requests' | 'error' };

/** Ce que le serveur répond à une réponse : le morceau corrigé, ou une seconde tentative (rien n'est compté, seul ce qui est juste est dit). */
export type PlaySubmitOutcome =
  | { readonly kind: 'answered'; readonly answered: PlayAnswer; readonly standing: LinkStanding | null }
  | { readonly kind: 'retry'; readonly artistFound: boolean; readonly titleFound: boolean };

/**
 * Adaptateur de l'API de jeu du module Playlists : lire le défi par son lien, créer ou reprendre la partie d'un joueur, l'écoute, les indices et
 * les réponses. Seule porte d'entrée vers le client généré pour le jeu ; il rend des types du domaine et des promesses.
 */
@Injectable()
export class PlaylistPlayApi {
  private readonly client = inject(PlaylistsClient);

  async view(code: string): Promise<ViewOutcome> {
    try {
      return { kind: 'ok', challenge: toChallenge(await firstValueFrom(this.client.getPlaylistChallenge(code))) };
    } catch (error) {
      return { kind: (await toAppError(error)).code === CHALLENGE_NOT_FOUND ? 'not_found' : 'error' };
    }
  }

  /** Le navigateur a d'abord une identité (le guest se crée avant) : le serveur répond 401 sinon. */
  async start(code: string): Promise<StartOutcome> {
    try {
      return { kind: 'ok', play: toStarted(await firstValueFrom(this.client.startPlaylistSession(code))) };
    } catch (error) {
      const { code: errorCode } = await toAppError(error);
      if (errorCode === CHALLENGE_NOT_FOUND) return { kind: 'not_found' };
      if (errorCode === DEEZER_UNAVAILABLE) return { kind: 'deezer_unavailable' };
      if (errorCode === 'common.too_many_requests') return { kind: 'too_many_requests' };
      return { kind: 'error' };
    }
  }

  /** « Abandonner » : la partie est close avec le score des morceaux répondus. `false` si le serveur la refuse (déjà terminée) ou ne répond pas. */
  async abandon(sessionId: number): Promise<boolean> {
    try {
      await firstValueFrom(this.client.abandonPlaylistSession(sessionId));
      return true;
    } catch {
      return false;
    }
  }

  /** Pose le plus long palier écouté sur le morceau en cours : le serveur fixe le plancher anti-triche (piège 35). */
  async updateListening(sessionId: number, position: number, listenedSeconds: number): Promise<void> {
    await firstValueFrom(this.client.updatePlaylistListening(sessionId, { position, listenedSeconds }));
  }

  /** Prend l'indice du morceau en cours : le serveur en choisit le niveau d'après l'écoute qu'il a vue. Les refus attendus sont des issues. */
  async requestHint(sessionId: number, position: number): Promise<HintOutcome> {
    try {
      const response = await firstValueFrom(this.client.requestPlaylistHint(sessionId, { position }));
      return { kind: 'ok', hint: toHint(response), hintsRemaining: response.hintsRemaining };
    } catch (error) {
      const { code } = await toAppError(error);
      if (code === HINT_LOCKED) return { kind: 'locked' };
      if (code === HINT_LIMIT_REACHED) return { kind: 'limit' };
      return { kind: 'error' };
    }
  }

  /**
   * Envoie la réponse. Une coupure réseau ou une erreur serveur est retentée (2 fois, 1 s d'écart) : sans enregistrement, la partie ne se
   * termine jamais côté serveur. Une erreur applicative (4xx) remonte tout de suite (piège 32).
   */
  async submitAnswer(sessionId: number, submission: RoundSubmission): Promise<PlaySubmitOutcome> {
    const body = {
      position: submission.trackId,
      listenedSeconds: submission.listenedSeconds,
      artist: submission.artist ?? undefined,
      title: submission.title ?? undefined,
    };
    const request = this.client.submitPlaylistAnswer(sessionId, body).pipe(
      retry({ count: SUBMIT_RETRIES, delay: error => (isRetryable(error) ? timer(SUBMIT_RETRY_DELAY_MS) : throwError(() => error)) }),
    );
    const response = await firstValueFrom(request);
    return response.retry
      ? { kind: 'retry', artistFound: response.artistCorrect, titleFound: response.titleCorrect }
      : { kind: 'answered', answered: toAnswered(submission.trackId, response), standing: toStanding(response.standing) };
  }
}

/** Une coupure réseau (statut 0) ou une erreur du serveur (5xx) : la réponse est renvoyée ; un refus applicatif (4xx) ne l'est jamais. */
function isRetryable(error: unknown): boolean {
  const status = (error as { status?: unknown } | null)?.status;
  return typeof status === 'number' && (status === 0 || status >= 500);
}

function toChallenge(view: PlaylistChallengeView): PlayChallenge {
  return {
    code: view.code,
    title: view.playlistTitle,
    coverUrl: view.playlistCoverUrl ?? null,
    trackCount: view.trackCount,
    creatorScore: view.creatorScore ?? null,
    creatorPseudo: view.creatorPseudo ?? null,
    groupChallenge: view.groupChallenge
      ? {
          groupName: view.groupChallenge.groupName,
          memberCount: view.groupChallenge.memberCount,
          playedCount: view.groupChallenge.playedCount,
          ranking: view.groupChallenge.ranking?.map(r => ({ pseudo: r.pseudo, score: r.score, rank: r.rank, isMe: r.isMe })) ?? null,
        }
      : null,
    settings: {
      allowedDurationsSeconds: view.allowedDurationsSeconds,
      durationScores: view.durationScores.map(d => ({ seconds: d.seconds, score: d.score })),
      retryScorePercent: view.retryScorePercent,
      hintsPerChallenge: view.hintsPerChallenge,
      hintUnlockSeconds: view.hintUnlockSeconds,
    },
  };
}

function toStanding(standing: { rank: number; total: number } | null | undefined): LinkStanding | null {
  return standing ? { rank: standing.rank, total: standing.total } : null;
}

function toHint(hint: PlaylistHintResponse): RoundHint {
  return { level: hint.level, facts: hint.facts.map(f => ({ kind: f.kind as HintFactKind, value: f.value })) };
}

function toStarted(response: StartPlaylistSessionResponse): StartedPlay {
  const current = response.currentTrack;
  return {
    sessionId: response.sessionId,
    tracks: response.tracks.map(t => ({ position: t.position, previewUrl: t.previewUrl })),
    isCompleted: response.isCompleted,
    nextPosition: response.nextPosition,
    answers: response.completedAnswers.map(toResumed),
    currentTrack: current
      ? {
          position: current.position,
          listenedSeconds: current.listenedSeconds,
          failedAttempts: current.failedAttempts ?? 0,
          artistFound: current.artistFound ?? false,
          titleFound: current.titleFound ?? false,
          hint: current.hint ? toHint(current.hint) : null,
        }
      : null,
    hintsRemaining: response.hintsRemaining,
    canRedraw: response.canRedraw,
    standing: toStanding(response.standing),
    progress: response.progress ? { seenTracks: response.progress.seenTracks, playableTracks: response.progress.playableTracks ?? null, previousBest: response.progress.previousBest ?? null } : null,
  };
}

function toResumed(answer: ResumedPlaylistAnswer): PlayAnswer {
  return {
    position: answer.position, artistCorrect: answer.artistCorrect, titleCorrect: answer.titleCorrect, score: answer.score,
    listenedSeconds: answer.listenedSeconds, correctArtist: answer.correctArtist, correctTitle: answer.correctTitle,
    deezerTrackId: answer.deezerTrackId, coverUrl: answer.coverUrl ?? null,
  };
}

function toAnswered(position: number, response: PlaylistAnswerResponse): PlayAnswer {
  return {
    position, artistCorrect: response.artistCorrect, titleCorrect: response.titleCorrect, score: response.score,
    listenedSeconds: response.listenedSeconds, correctArtist: response.correctArtist, correctTitle: response.correctTitle,
    deezerTrackId: response.deezerTrackId, coverUrl: response.coverUrl ?? null,
  };
}

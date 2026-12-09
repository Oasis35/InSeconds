import { effect, untracked } from '@angular/core';
import { HintError, HintOutcome, RoundHint } from '../domain/hint';
import { TrackRoundStore } from './track-round.store';

/**
 * Les écoutes d'une partie serveur, envoyées dans l'ordre (le serveur garde le maximum vu : son plancher d'écoute ne descend jamais, piège 35) et
 * jamais deux fois pour le même palier. Partagé par les modes qui ont une partie côté serveur.
 */
export class ListeningReporter {
  private queue: Promise<void> = Promise.resolve();
  private readonly sent = new Map<number, number>();

  constructor(private readonly send: (position: number, seconds: number) => Promise<void>) {}

  /** Un morceau qui démarre : son écoute repart de zéro. */
  forget(position: number): void {
    this.sent.delete(position);
  }

  /** Vrai si ce palier est plus long que ce qui est déjà parti pour ce morceau. */
  isNew(position: number, seconds: number): boolean {
    return seconds > (this.sent.get(position) ?? 0);
  }

  report(position: number, seconds: number): void {
    this.sent.set(position, seconds);
    this.queue = this.queue.then(() => this.send(position, seconds)).catch(() => {
      // Pas partie : on la renverra au prochain changement de palier.
      if (this.sent.get(position) === seconds) this.sent.delete(position);
    });
  }

  /** Résolu quand toutes les écoutes déjà annoncées sont parties : un indice se demande après (le serveur choisit son niveau d'après elles). */
  settled(): Promise<void> {
    return this.queue;
  }
}

/** Ce que la prise d'un indice change à l'état : l'indice rendu, le stock, ou l'erreur à dire. */
export interface HintPatch {
  readonly hint?: RoundHint;
  readonly hintsRemaining?: number;
  readonly hintError?: HintError;
}

/** Le changement d'état qu'un refus ou un succès du serveur entraîne : « plus d'indice » vide le stock, tout autre refus se dit (un clic sans effet ne dit pas pourquoi). */
export function hintPatch(outcome: HintOutcome): HintPatch {
  if (outcome.kind === 'ok') return { hint: outcome.hint, hintsRemaining: outcome.hintsRemaining };
  if (outcome.kind === 'limit') return { hintsRemaining: 0 };
  return { hintError: outcome.kind };
}

/** Ce que la demande d'un indice change à l'état, en plus de son résultat : le chargement. */
export type HintState = HintPatch & { readonly hintLoading?: boolean };

/**
 * Prend l'indice du morceau `position` : la demande attend que l'écoute choisie soit partie au serveur (c'est d'après ce qu'il a vu qu'il choisit
 * le niveau, piège 35), puis son résultat se pose par `patch`. Le joueur qui a changé de morceau pendant la demande ne reçoit rien.
 */
export async function requestRoundHint(o: {
  readonly position: number;
  readonly currentPosition: () => number;
  readonly listening: ListeningReporter;
  readonly request: (position: number) => Promise<HintOutcome>;
  readonly patch: (state: HintState) => void;
}): Promise<void> {
  o.patch({ hintLoading: true });
  try {
    await o.listening.settled();
    const outcome = await o.request(o.position);
    if (o.currentPosition() === o.position) o.patch(hintPatch(outcome));
  } finally {
    o.patch({ hintLoading: false });
  }
}

/** Chaque palier choisi de la manche part au serveur ; l'effet ne fait que suivre la manche, il ne lance jamais de son. À appeler dans un contexte d'injection. */
export function followChosenListening(round: InstanceType<typeof TrackRoundStore>, sync: (position: number, seconds: number) => void): void {
  effect(() => {
    const position = round.trackId();
    const seconds = round.chosenSeconds();
    untracked(() => {
      if (position !== null) sync(position, seconds);
    });
  });
}

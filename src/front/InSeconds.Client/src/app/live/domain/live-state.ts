import { RoundResult } from '../../gameplay/domain/round-result';
import { RoundScoring } from '../../gameplay/domain/stake';

/** Où en est le train : à l'arrêt, un morceau va partir, un morceau se joue. */
export type LivePhase = 'parked' | 'countdown' | 'playing';

/** Le morceau et ce que le joueur en a trouvé, donnés après sa réponse ou la fin du temps, jamais avant. */
export interface LiveReveal {
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly score: number;
  readonly listenedSeconds: number;
  /** Faux : le temps s'est écoulé sans réponse. */
  readonly answered: boolean;
  readonly correctArtist: string;
  readonly correctTitle: string;
  readonly coverUrl: string | null;
  readonly deezerTrackId: number;
}

/** Un autre joueur du même morceau ; ni ce qu'il a tapé, ni son score. */
export interface LiveOther {
  readonly pseudo: string;
  /** Faux : il cherche encore. */
  readonly done: boolean;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly listenedSeconds: number;
}

/** Le morceau en cours, ou le dernier pendant le compte à rebours. */
export interface LiveStop {
  readonly number: number;
  readonly remainingSeconds: number;
  /** Le temps donné à ce morceau, figé à son départ. */
  readonly totalSeconds: number;
  /** Le joueur était à bord à son départ : c'est aussi son morceau. */
  readonly playing: boolean;
  readonly previewUrl: string | null;
  readonly waveform: string | null;
  readonly listenedSeconds: number;
  readonly reveal: LiveReveal | null;
  /** Les autres joueurs de ce morceau ; vide tant que le joueur n'a pas son propre résultat. */
  readonly others: readonly LiveOther[];
}

export interface LiveTripStop {
  readonly stopNumber: number;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly score: number;
}

/** Le trajet du joueur. */
export interface LiveTrip {
  readonly length: number;
  readonly totalScore: number;
  readonly completed: boolean;
  /** Le temps moyen mis à répondre, puis passé à attendre les autres, en secondes entières ; `null` tant qu'on ne sait pas. */
  readonly averageAnswerSeconds: number | null;
  readonly averageWaitSeconds: number | null;
  readonly stops: readonly LiveTripStop[];
}

/** Le train vu par ce joueur. Les moments sont des durées comptées depuis la réception, jamais des heures : l'horloge du téléphone peut être décalée. */
export interface LiveState {
  readonly phase: LivePhase;
  readonly aboard: boolean;
  readonly nextInSeconds: number | null;
  /** La durée du compte à rebours entre deux morceaux. */
  readonly pauseSeconds: number;
  readonly waitingForOthers: number;
  readonly stop: LiveStop | null;
  readonly trip: LiveTrip | null;
  readonly durationScores: RoundScoring['durationScores'];
}

/** Ce qu'il reste d'une durée reçue il y a `elapsedMs`, jamais négatif. */
export const secondsLeft = (seconds: number, elapsedMs: number): number => Math.max(0, seconds - elapsedMs / 1000);

/** Le numéro du morceau dans le trajet : il avance au départ du suivant, pas à la réponse (`answered` : le résultat est à l'écran). */
export function tripPosition(trip: LiveTrip | null, answered: boolean): number {
  if (!trip) return 1;
  return Math.max(1, Math.min(trip.length, trip.stops.length + (answered ? 0 : 1)));
}

/** Où en est un autre joueur : il cherche encore, il a tout trouvé, un seul des deux, ou rien (clé `live.others.*`). */
export function otherOutcome(other: LiveOther): 'searching' | 'found' | 'artist' | 'title' | 'missed' {
  if (!other.done) return 'searching';
  if (other.artistCorrect) return other.titleCorrect ? 'found' : 'artist';
  return other.titleCorrect ? 'title' : 'missed';
}

/** Le résultat du morceau tel que la carte de révélation du jeu l'affiche ; les autres joueurs n'y sont pas (aucune statistique dans le live). */
export function toRoundResult(reveal: LiveReveal): RoundResult {
  return {
    artistCorrect: reveal.artistCorrect, titleCorrect: reveal.titleCorrect, correctArtist: reveal.correctArtist, correctTitle: reveal.correctTitle,
    coverUrl: reveal.coverUrl, listenedSeconds: reveal.listenedSeconds, distribution: [], notFoundCount: 0,
  };
}

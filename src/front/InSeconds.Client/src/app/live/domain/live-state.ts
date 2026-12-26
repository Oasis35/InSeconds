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
  /** Sa réaction à ce morceau ; `null` s'il n'en a pas envoyé. */
  readonly reaction: LiveReaction | null;
}

/** Les réactions possibles après sa réponse : des choix fermés, jamais de texte libre. */
export const LIVE_REACTIONS = ['bravo', 'hard', 'love'] as const;
export type LiveReaction = (typeof LIVE_REACTIONS)[number];

export const asReaction = (value: string | null | undefined): LiveReaction | null => LIVE_REACTIONS.find(r => r === value) ?? null;

/** Son avis sur le morceau entendu : le revoir encore, ou moins souvent. */
export const LIVE_VOTES = ['more', 'less'] as const;
export type LiveVote = (typeof LIVE_VOTES)[number];

export const asVote = (value: string | null | undefined): LiveVote | null => LIVE_VOTES.find(v => v === value) ?? null;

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
  /** Les pseudos des autres qui ont répondu : le fait seul, connu même en cherchant encore. */
  readonly answered: readonly string[];
  /** La réaction qu'il a envoyée à ce morceau. */
  readonly reaction: LiveReaction | null;
  /** Sa réponse est partie et son résultat est retenu jusqu'à la fin du morceau (révélation ensemble). */
  readonly sent: boolean;
  /** Son vote sur ce morceau, vu de lui seul. */
  readonly vote: LiveVote | null;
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
  /** Le direct est ouvert : on peut se connecter au hub. */
  readonly push: boolean;
  /** Monte à chaque état rendu par le serveur : de deux états reçus, le plus petit est le plus ancien. */
  readonly sequence: number;
  /** Les pseudos des autres joueurs à bord, connus aussi avant de monter. */
  readonly riders: readonly string[];
}

/** Qui est monté et qui est descendu entre deux états. */
export interface RiderChanges {
  readonly joined: readonly string[];
  readonly left: readonly string[];
}

export function riderChanges(before: readonly string[], after: readonly string[]): RiderChanges {
  return { joined: after.filter(name => !before.includes(name)), left: before.filter(name => !after.includes(name)) };
}

/** « Léa, Tom et Nina », dans la langue de l'interface. */
export const joinNames = (names: readonly string[], lang: string): string => new Intl.ListFormat(lang, { type: 'conjunction' }).format(names);

/** Ceux avec qui la partie s'est jouée : les joueurs déjà croisés, plus ceux de ce morceau, sans doublon et par ordre alphabétique. */
export function withCompanions(met: readonly string[], others: readonly LiveOther[]): readonly string[] {
  const added = others.map(o => o.pseudo).filter(pseudo => !met.includes(pseudo));
  return added.length ? [...met, ...added].sort((a, b) => a.localeCompare(b)) : met;
}

/** Le joueur lui-même, sur la même ligne que les autres ; son nom est « Toi ». */
export const ownLine = (reveal: LiveReveal): LiveOther => ({
  pseudo: '', done: true, artistCorrect: reveal.artistCorrect, titleCorrect: reveal.titleCorrect, listenedSeconds: reveal.listenedSeconds, reaction: null,
});

/** Ce qu'il reste d'une durée reçue il y a `elapsedMs`, jamais négatif. */
export const secondsLeft = (seconds: number, elapsedMs: number): number => Math.max(0, seconds - elapsedMs / 1000);

/** Au plus tôt entre deux relectures calées sur un départ. */
const MIN_REFRESH_MS = 100;
/** La relecture visée tombe juste après le départ, pas juste avant. */
const DEPARTURE_MARGIN_MS = 50;
/** Le morceau se fait attendre (Deezer) : on redemande plus souvent, sans dépasser la limite d'appels du serveur. */
export const LATE_DEPARTURE_MS = 1000;

/**
 * Dans combien de temps relire l'état : au rythme habituel, sauf à l'approche d'un départ, relu pile à la fin du compte à rebours pour que les téléphones
 * partent presque ensemble. `elapsedMs` : le temps passé depuis la réception de l'état.
 */
export function refreshDelay(state: LiveState | null, elapsedMs: number, pollMs: number): number {
  if (!state?.aboard || state.phase !== 'countdown' || state.nextInSeconds === null) return pollMs;
  if (state.nextInSeconds === 0) return Math.min(pollMs, LATE_DEPARTURE_MS);
  return Math.min(pollMs, Math.max(MIN_REFRESH_MS, state.nextInSeconds * 1000 - elapsedMs + DEPARTURE_MARGIN_MS));
}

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

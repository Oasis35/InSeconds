import { ReturnRecap } from './home-line';
import { RoundHint } from '../../gameplay/domain/hint';
import { Streak } from './streak';

/** Ce que le serveur dit de la partie du jour pour ce navigateur (`GET /api/daily/today`). */
export type TodayState = 'no_challenge' | 'admin_locked' | 'can_start' | 'resumable' | 'already_played' | 'abandoned';

export interface DailyToday {
  readonly state: TodayState;
  /** Morceaux du défi (0 sans défi). */
  readonly tracksCount: number;
  /** Morceaux déjà répondus, quand la partie est à reprendre. */
  readonly completedCount: number;
  readonly streak: Streak;
  /** Parties terminées par le joueur, tous jours confondus (panneau de série d'un compte, bandeau « crée un compte » d'un invité). */
  readonly completedGames: number;
  /** Le record du joueur : son meilleur score sur une partie terminée, tous jours confondus (vide sans partie terminée). */
  readonly bestScore: number | null;
  /** La médiane d'hier, pour qui n'a pas encore de record ; vide sous 5 parties terminées hier, ou pour un joueur qui a un record. */
  readonly yesterdayMedian: number | null;
  /** De quoi accueillir un habitué d'une phrase (compte avec assez de parties) ; `null` sinon. */
  readonly recap: ReturnRecap | null;
}

/** Les réglages publics du défi du jour : paliers d'écoute, barème. */
export interface DailySettings {
  readonly tracksPerChallenge: number;
  readonly allowedDurationsSeconds: readonly number[];
  /** Ce que rapporte chaque palier, artiste et titre trouvés : les points en jeu du lecteur. */
  readonly durationScores: readonly DurationScoreSetting[];
  /** Le pourcentage du score à la seconde tentative (0 : pas de seconde tentative). */
  readonly retryScorePercent: number;
  /** Les indices accordés pour tout le défi (0 : aucun). */
  readonly hintsPerChallenge: number;
  /** Les durées d'écoute qui ouvrent chaque niveau d'indice, dans l'ordre. */
  readonly hintUnlockSeconds: readonly number[];
}

/** Un palier d'écoute et ses points. */
export interface DurationScoreSetting {
  readonly seconds: number;
  readonly score: number;
}

/**
 * Un morceau à jouer : sa position, et son extrait. Ni nom ni pochette avant la réponse (piège 31). L'adresse d'un extrait mène à l'extrait entier :
 * le serveur ne donne que celle du morceau en cours, celle du suivant arrive avec la réponse.
 */
export interface TrackSlot {
  readonly position: number;
  /** `null` : pas encore donnée (morceau à venir) ; vide : Deezer n'a pas d'extrait, le joueur passe le morceau. */
  readonly previewUrl: string | null;
  /** La forme de l'extrait calculée par l'API (blob en base64) ; `null` si elle n'est pas prête : le navigateur calcule la sienne. */
  readonly waveform?: string | null;
}

/** Combien de joueurs ont trouvé le morceau en écoutant ce palier. */
export interface GuessBucket {
  readonly durationSeconds: number;
  readonly count: number;
}

/**
 * Un morceau répondu, tel que le serveur le révèle : la réponse du joueur, les points, la bonne réponse et, juste après l'envoi,
 * ce qu'en ont fait les autres (absent pour une réponse relue à la reprise).
 */
export interface AnsweredTrack {
  readonly position: number;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly score: number;
  readonly listenedSeconds: number;
  readonly correctArtist: string;
  readonly correctTitle: string;
  readonly deezerTrackId: number;
  /** La pochette n'arrive qu'avec la réponse (piège 31, piège 47 : jamais gardée hors de la mémoire de la page). */
  readonly coverUrl: string | null;
  readonly averageSecondsWhenCorrect: number | null;
  readonly distribution: readonly GuessBucket[];
  readonly notFoundCount: number;
}

/** Ce que la partie a déjà vu du morceau en cours (reprise) : le plancher d'écoute. */
export interface ResumedTrack {
  readonly position: number;
  readonly listenedSeconds: number;
  /** Les tentatives ratées déjà enregistrées sur ce morceau (1 : la seconde tentative est en cours). */
  readonly failedAttempts: number;
  /** À la seconde tentative : ce qui était juste à la première (les pastilles reviennent à la reprise). */
  readonly artistFound: boolean;
  /** À la seconde tentative : le palier de la première. */
  readonly failedSeconds?: number | null;
  readonly titleFound: boolean;
  /** L'indice déjà pris sur ce morceau, s'il y en a un (rendu à la reprise). */
  readonly hint?: RoundHint | null;
}

export interface StartedSession {
  readonly sessionId: number;
  readonly tracks: readonly TrackSlot[];
  readonly streak: Streak;
  readonly isResuming: boolean;
  /** Le morceau à jouer maintenant : le premier sans réponse. */
  readonly nextPosition: number;
  readonly completedAnswers: readonly AnsweredTrack[];
  readonly currentTrack: ResumedTrack | null;
  /** Les indices qu'il reste au joueur pour ce défi. */
  readonly hintsRemaining: number;
}

/** La réponse du joueur au serveur : un `RoundSubmission` de la manche, sans l'identifiant de morceau (c'est la position). */
export interface AnswerToSend {
  readonly position: number;
  readonly listenedSeconds: number;
  readonly wasExtended: boolean;
  readonly artist: string | null;
  readonly title: string | null;
  readonly keepFound?: boolean;
}

/** Ce que le serveur répond à une réponse : le morceau corrigé, ou une seconde tentative (rien n'est compté, seul ce qui est juste est dit). */
export type SubmitOutcome =
  | { readonly kind: 'answered'; readonly answered: AnsweredTrack; readonly nextPreviewUrl: string | null }
  | { readonly kind: 'retry'; readonly artistFound: boolean; readonly titleFound: boolean };

/** Les chiffres d'un morceau pour la liste de résultats (récap, « déjà joué »). */
export interface TrackStat {
  readonly position: number;
  readonly artist: string;
  readonly title: string;
  /** Année de sortie ; vide si inconnue. */
  readonly releaseYear: number | null;
  readonly deezerTrackId: number;
  readonly coverUrl: string | null;
  readonly averageSecondsWhenCorrect: number | null;
  /** Ce que le joueur en a fait ; vide s'il n'a pas de partie terminée. */
  readonly artistCorrect: boolean | null;
  readonly titleCorrect: boolean | null;
  readonly listenedSeconds: number | null;
  readonly score: number | null;
  readonly distribution: readonly GuessBucket[];
  readonly notFoundCount: number;
}

/** Une tranche de l'égaliseur des scores du jour. */
export interface ScoreBucket {
  readonly minScore: number;
  readonly maxScore: number;
  readonly count: number;
}

/**
 * Ce que l'historique dit du joueur (sa partie du jour finie seulement) : de quoi situer sa partie quand trop peu de joueurs ont joué le même jour.
 * Ses parties comptées sont celles terminées avant aujourd'hui.
 */
export interface DayHistory {
  /** Le palier du morceau trouvé le plus vite aujourd'hui. */
  readonly fastestSeconds: number | null;
  /** Part des réponses des 30 derniers jours trouvées aussi vite ; vide quand il n'y en a pas assez. */
  readonly fastestFoundPercent: number | null;
  readonly previousGames: number;
  readonly previousBestScore: number | null;
  readonly previousAverageScore: number | null;
}

/** Les statistiques du jour (`GET /api/daily/stats/today`). `tracks` est vide tant que la partie du joueur n'est pas finie (piège 31). */
export interface DayStats {
  readonly yourScore: number | null;
  readonly medianScore: number;
  readonly totalPlayers: number;
  readonly currentStreak: number;
  readonly tracks: readonly TrackStat[];
  readonly freezesUsed: number;
  readonly freezeMilestone: boolean;
  readonly minScore: number | null;
  readonly maxScore: number | null;
  readonly maxPossibleScore: number;
  readonly scoreDistribution: readonly ScoreBucket[];
  readonly betterThanPercent: number | null;
  /** Vide tant que le joueur n'a pas fini sa partie du jour. */
  readonly history?: DayHistory | null;
  /** Le score des morceaux répondus d'une partie abandonnée ; vide sans partie abandonnée ou sans aucune réponse. */
  readonly abandonedScore?: number | null;
}

/** Ce que le démarrage d'une partie peut donner (jamais une erreur : les refus du jeu sont des issues). */
export type StartOutcome =
  | { readonly kind: 'ok'; readonly session: StartedSession }
  | { readonly kind: 'already_played'; readonly abandoned: boolean }
  | { readonly kind: 'no_challenge' }
  | { readonly kind: 'admin_locked' }
  | { readonly kind: 'error' };

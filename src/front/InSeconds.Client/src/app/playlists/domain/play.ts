import { RoundHint } from '../../gameplay/domain/hint';
import { RoundResult } from '../../gameplay/domain/round-result';
import { ShareTrack } from '../../gameplay/domain/share-text';
import { RoundScoring } from '../../gameplay/domain/stake';

/** Les règles de la manche d'un défi sur playlist : celles du défi du jour (même réglage, lues à chaud par le serveur). */
export interface PlaySettings extends RoundScoring {
  readonly allowedDurationsSeconds: readonly number[];
  /** Les indices du défi (0 : aucun) et les durées d'écoute qui ouvrent chaque niveau. */
  readonly hintsPerChallenge: number;
  readonly hintUnlockSeconds: readonly number[];
}

/** Ce que la page de jeu apprend du défi, sans cookie : le titre et l'image de la playlist (jamais un morceau) et les règles. */
export interface PlayChallenge {
  readonly code: string;
  readonly title: string;
  /** L'adresse de l'image de la playlist chez Deezer, ou `null` ; affichée en petit, jamais gardée. */
  readonly coverUrl: string | null;
  readonly trackCount: number;
  readonly settings: PlaySettings;
  /** Le score que le créateur a fait sur son lien (un nombre seul) : le « score à battre » ; `null` tant qu'il n'a pas fini. */
  readonly creatorScore: number | null;
  /** Le pseudo du compte du créateur (« Défi lancé par Léa »), toujours signé ; `null` si son compte n'existe plus. */
  readonly creatorPseudo: string | null;
  /** Le défi proposé à un groupe **dont le joueur est membre** ; `null` pour tout autre spectateur (le lien reste ordinaire, aucune trace du groupe). */
  readonly groupChallenge: PlayGroupChallenge | null;
}

/** Un groupe du créateur, pour lui proposer le défi en fin de partie : occupé s'il a déjà un défi en cours, proposé si c'est justement celui-ci. */
export interface CreatorGroup {
  readonly groupId: number;
  readonly name: string;
  readonly busy: boolean;
  readonly proposed: boolean;
}

/** Une ligne du classement du groupe : le pseudo, le score et la place (les égalités partagent la meilleure). */
export interface GroupRankRow {
  readonly pseudo: string;
  readonly score: number;
  readonly rank: number;
  readonly isMe: boolean;
}

/** Le défi de groupe vu par un membre : le groupe, combien ont joué, et le classement avec les pseudos une fois sa partie terminée (`null` avant). */
export interface PlayGroupChallenge {
  readonly groupName: string;
  readonly memberCount: number;
  readonly playedCount: number;
  readonly ranking: readonly GroupRankRow[] | null;
}

/** La place d'une partie terminée parmi celles du lien : « 2e sur 7 », sans aucun pseudo ni identifiant. */
export interface LinkStanding {
  readonly rank: number;
  readonly total: number;
}

/** Un morceau à jouer : sa position, et son extrait (vide si Deezer n'en a pas). Ni nom ni pochette avant la réponse (piège 31). */
export interface PlayTrackSlot {
  readonly position: number;
  readonly previewUrl: string;
}

/** Un morceau répondu, tel que le serveur l'a corrigé (les points sont ceux du serveur). */
export interface PlayAnswer {
  readonly position: number;
  readonly artistCorrect: boolean;
  readonly titleCorrect: boolean;
  readonly score: number;
  readonly listenedSeconds: number;
  readonly correctArtist: string;
  readonly correctTitle: string;
  readonly deezerTrackId: number;
  readonly coverUrl: string | null;
}

/** Ce que la partie a déjà vu du morceau en cours (reprise) : le plancher d'écoute, la seconde tentative, l'indice pris. */
export interface ResumedPlayTrack {
  readonly position: number;
  readonly listenedSeconds: number;
  readonly failedAttempts: number;
  readonly artistFound: boolean;
  readonly titleFound: boolean;
  readonly hint: RoundHint | null;
}

/** La partie d'un joueur sur ce défi, créée ou reprise ; terminée, elle rend ses réponses et aucun extrait. */
export interface StartedPlay {
  readonly sessionId: number;
  readonly tracks: readonly PlayTrackSlot[];
  readonly isCompleted: boolean;
  /** Le morceau à jouer maintenant : le premier sans réponse. */
  readonly nextPosition: number;
  readonly answers: readonly PlayAnswer[];
  readonly currentTrack: ResumedPlayTrack | null;
  readonly hintsRemaining: number;
  /** Le joueur est le créateur du défi : « Tirer 5 autres » lui est ouvert. */
  readonly canRedraw: boolean;
  /** Où en est le créateur sur la playlist (morceaux vus, meilleur score avant cette partie) ; `null` pour un ami. */
  readonly progress: PlaylistProgress | null;
  /** La place de la partie terminée parmi celles du lien ; `null` pour une partie en cours ou abandonnée. */
  readonly standing: LinkStanding | null;
}

/** Ce que la fin de partie dit au créateur : « 50 / 87 titres vus · ton record 3 850 ». */
export interface PlaylistProgress {
  /** Les morceaux distincts déjà tirés sur la playlist, ce défi compris. */
  readonly seenTracks: number;
  /** Les morceaux jouables de la playlist à ce tirage, `null` : inconnu. */
  readonly playableTracks: number | null;
  /** Le meilleur score de ses autres parties terminées sur cette playlist, `null` : aucune. */
  readonly previousBest: number | null;
}

/** Ce que la carte de révélation montre d'un morceau répondu : pas de statistiques des autres joueurs, un défi sur playlist n'en a pas. */
export function toRoundResult(answer: PlayAnswer): RoundResult {
  return {
    artistCorrect: answer.artistCorrect,
    titleCorrect: answer.titleCorrect,
    correctArtist: answer.correctArtist,
    correctTitle: answer.correctTitle,
    coverUrl: answer.coverUrl,
    listenedSeconds: answer.listenedSeconds,
    distribution: [],
    notFoundCount: 0,
  };
}

/** Le total de la partie : la somme des points des morceaux répondus. */
export function totalOf(answers: readonly PlayAnswer[]): number {
  return answers.reduce((sum, answer) => sum + answer.score, 0);
}

/** Le morceau dont l'artiste a été trouvé au plus court palier : la phrase du résultat (« Daft Punk reconnu en 0,5 s »). */
export interface FastestFind {
  readonly artist: string;
  readonly seconds: number;
}

/** Le plus rapide des artistes trouvés (égalité : le premier morceau) ; `null` si aucun artiste n'a été trouvé : mieux vaut pas de phrase qu'une phrase creuse. */
export function fastestFind(answers: readonly PlayAnswer[]): FastestFind | null {
  const found = answers.filter(a => a.artistCorrect).sort((a, b) => a.listenedSeconds - b.listenedSeconds || a.position - b.position)[0];
  return found ? { artist: found.correctArtist, seconds: found.listenedSeconds } : null;
}

/** Ce que le texte partagé dit de la partie : un morceau par ligne, dans l'ordre de la partie. */
export function toShareTracks(answers: readonly PlayAnswer[]): ShareTrack[] {
  return [...answers].sort((a, b) => a.position - b.position).map(a => ({ artistCorrect: a.artistCorrect, titleCorrect: a.titleCorrect, listenedSeconds: a.listenedSeconds }));
}

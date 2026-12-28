import { PlayerGameStatus } from './registered-player';

/** Une playlist d'un joueur : `id` mène à sa fiche dans l'écran Playlists, `games` compte les parties de tout le monde. */
export interface PlayerPlaylist {
  id: number;
  title: string;
  challenges: number;
  games: number;
}

/** Une partie d'un joueur sur un défi de playlist (30 derniers jours). */
export interface PlayerPlaylistGame {
  title: string;
  /** Le pseudo de celui qui a fait le défi, `null` quand c'est le joueur lui-même. */
  creator: string | null;
  startedAt: string;
  status: PlayerGameStatus;
  /** Seulement pour une partie terminée. */
  score: number | null;
}

/** Ce qu'un joueur a fait des défis sur playlist. */
export interface PlayerPlaylists {
  created: number;
  games: number;
  /** Ses parties sur le défi d'un autre. */
  atOthers: number;
  playlists: readonly PlayerPlaylist[];
  recent: readonly PlayerPlaylistGame[];
}

/** Une partie au Live ; `stops` morceaux passés, moins de `stopsPerGame` : elle n'est pas allée au bout. */
export interface PlayerLiveGame {
  startedAt: string;
  score: number;
  stops: number;
}

/** Ce qu'un joueur a fait au Live. */
export interface PlayerLive {
  /** Ses parties encore gardées : 90 jours. */
  games: number;
  record: number | null;
  /** Les jours joués sur les sept derniers. */
  activeDays: number;
  stopsPerGame: number;
  recent: readonly PlayerLiveGame[];
}

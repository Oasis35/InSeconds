/** Un défi sur playlist tel que son créateur le voit après l'avoir créé (ou tiré 5 autres) : jamais un morceau (le serveur n'en dit aucun). */
export interface CreatedChallenge {
  readonly code: string;
  readonly title: string;
  /** L'adresse de l'image de la playlist chez Deezer, ou `null` ; affichée en petit, jamais gardée. */
  readonly coverUrl: string | null;
  /** Combien de morceaux jouables la playlist offre. */
  readonly playableTracks: number;
  /** Combien de ces morceaux le créateur a déjà vus, ce défi compris. */
  readonly seenTracks: number;
  /** La playlist est petite : il retrouvera vite les mêmes morceaux. */
  readonly smallPlaylist: boolean;
  /** Défi bâti depuis une playlist Spotify : combien de morceaux Spotify a rendus (`playableTracks` est la part retrouvée chez Deezer) ; `null` pour une playlist Deezer. */
  readonly sourceTracks: number | null;
  /** Spotify a rendu son maximum (100) : la playlist en a sans doute davantage, que nous ne pouvons pas lire. */
  readonly sourceCapped: boolean;
}

/** Le texte collé tient dans la borne du serveur (300 caractères) : un lien de partage Deezer est bien plus court. */
export const PLAYLIST_INPUT_MAX = 300;

/** Un texte à envoyer : non vide, dans la borne. Le serveur dit ensuite si c'est une playlist Deezer. */
export function isPlaylistInputValid(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && trimmed.length <= PLAYLIST_INPUT_MAX;
}

/** Le chemin du défi, tel que le partage et le jeu l'ouvrent. */
export function challengePath(code: string): string {
  return `/p/${code}`;
}

/** Le lien complet à envoyer à un ami. */
export function challengeUrl(appUrl: string, code: string): string {
  return `${appUrl}${challengePath(code)}`;
}

/** Tous les morceaux ont déjà été vus : le prochain tirage reboucle, sans l'annoncer, mais l'écran suggère d'ajouter une autre playlist. */
export function isLooping(challenge: Pick<CreatedChallenge, 'playableTracks' | 'seenTracks'>): boolean {
  return challenge.seenTracks >= challenge.playableTracks;
}

/** Sous cette part de morceaux retrouvés chez Deezer, le créateur est prévenu avant de jouer. */
export const LOW_FOUND_SHARE = 0.5;

/** Ce que le créateur doit savoir avant de jouer : peu de morceaux retrouvés (Spotify), ou une petite playlist ; `null` si tout va bien. */
export type PlayWarning = 'low' | 'small';

export function playWarning(challenge: Pick<CreatedChallenge, 'playableTracks' | 'sourceTracks' | 'smallPlaylist'>): PlayWarning | null {
  if (challenge.sourceTracks !== null && challenge.playableTracks < challenge.sourceTracks * LOW_FOUND_SHARE) return 'low';
  return challenge.smallPlaylist ? 'small' : null;
}

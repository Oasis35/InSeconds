/** Un morceau que Spotify a rendu et que Deezer n'a pas (ou sans extrait) : le joueur peut le retrouver à la main. */
export interface LostTrack {
  readonly artist: string;
  readonly title: string;
}

/** Un résultat de recherche Deezer jouable : l'adresse de l'extrait est signée et périssable, jamais gardée ; aucune pochette. */
export interface SearchHit {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  readonly previewUrl: string;
}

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
  /** La playlist Deezer annonce plus de morceaux que le plafond de lecture : ce qu'elle annonce ; `null` sinon. */
  readonly truncatedFrom: number | null;
  /** Avec `truncatedFrom` : le nombre de morceaux lus au plus ; `null` sinon. */
  readonly truncatedAt: number | null;
  /** Défi bâti depuis une playlist Spotify : combien de morceaux Spotify a rendus (`playableTracks` est la part retrouvée chez Deezer) ; `null` pour une playlist Deezer. */
  readonly sourceTracks: number | null;
  /** Spotify a rendu son maximum (100) : la playlist en a sans doute davantage, que nous ne pouvons pas lire. */
  readonly sourceCapped: boolean;
  /** Les morceaux de la playlist Spotify introuvables chez Deezer, à retrouver à la main ; vide pour une playlist Deezer. */
  readonly lostTracks: readonly LostTrack[];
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

/** Ce que le créateur doit savoir avant de jouer : peu de morceaux retrouvés (Spotify), une playlist plus longue que le plafond de lecture, ou une petite playlist ; `null` si tout va bien. */
export type PlayWarning = 'low' | 'capped' | 'small';

export function playWarning(challenge: Pick<CreatedChallenge, 'playableTracks' | 'sourceTracks' | 'smallPlaylist' | 'truncatedFrom'>): PlayWarning | null {
  if (challenge.sourceTracks !== null && challenge.playableTracks < challenge.sourceTracks * LOW_FOUND_SHARE) return 'low';
  if (challenge.truncatedFrom !== null) return 'capped';
  return challenge.smallPlaylist ? 'small' : null;
}

/** Ce que le joueur tape d'abord pour retrouver un morceau perdu : « Artiste Titre ». */
export function lostTrackQuery(lost: LostTrack): string {
  return `${lost.artist} ${lost.title}`.trim();
}

/** Un morceau perdu retrouvé : il quitte la liste des perdus et rejoint le pool. */
export function withFound(challenge: CreatedChallenge, lost: LostTrack): CreatedChallenge {
  const lostTracks = challenge.lostTracks.filter(l => l !== lost);
  return lostTracks.length === challenge.lostTracks.length ? challenge : { ...challenge, lostTracks, playableTracks: challenge.playableTracks + 1 };
}

/** Une playlist faite à la main : au moins 5 morceaux (autant que le défi en tire), au plus 50 (bornes du serveur). */
export const HAND_MADE_MIN = 5;
export const HAND_MADE_MAX = 50;
/** Longueur maximale du nom facultatif (borne du serveur). */
export const HAND_MADE_TITLE_MAX = 100;

/** Un titre de la liste d'une playlist faite à la main ; `silent` : Deezer n'a pas (ou plus) d'extrait, il n'est jamais tiré. */
export interface PoolTrack {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  readonly silent: boolean;
}

/** La liste d'une playlist faite à la main, telle que le créateur la modifie. */
export interface HandMadePool {
  readonly title: string;
  readonly tracks: readonly PoolTrack[];
}

/** Ce qui change entre la liste d'origine et la liste modifiée : titres ajoutés et titres retirés (un remplacement compte un de chaque). */
export function poolDiff(original: readonly PoolTrack[], current: readonly PoolTrack[]): { readonly added: number; readonly removed: number } {
  const before = new Set(original.map(t => t.deezerTrackId));
  const after = new Set(current.map(t => t.deezerTrackId));
  return { added: current.filter(t => !before.has(t.deezerTrackId)).length, removed: original.filter(t => !after.has(t.deezerTrackId)).length };
}

/** Remplace `lost` par `hit` à sa place dans la liste (écrase : aucun historique) ; la liste est rendue telle quelle si `hit` y est déjà ou si `lost` n'y est plus. */
export function replaceTrack(list: readonly PoolTrack[], lostId: number, hit: SearchHit): readonly PoolTrack[] {
  if (list.some(t => t.deezerTrackId === hit.deezerTrackId) || !list.some(t => t.deezerTrackId === lostId)) return list;
  return list.map(t => (t.deezerTrackId === lostId ? { deezerTrackId: hit.deezerTrackId, artist: hit.artist, title: hit.title, silent: false } : t));
}

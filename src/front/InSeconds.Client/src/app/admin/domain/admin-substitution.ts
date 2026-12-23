/** Ce qu'a trouvé le moteur : le même enregistrement (même ISRC) ou une version proche (la seule à surveiller de près). */
export type SubstitutionKindName = 'same_isrc' | 'close_version';

/** La décision de l'admin sur une ligne : pas encore relue, relue (« c'est bon », verrouillée) ou choisie à la main (verrouillée). */
export type SubstitutionDecisionName = 'unreviewed' | 'confirmed' | 'chosen';

/** Pourquoi un remplaçant n'est pas un titre identique de même durée. */
export type SubstitutionReason = 'partial_artist' | 'numbered_part' | 'remaster' | 'extra_precision' | 'large_gap';

/** Une ligne de la revue : un titre muet, le titre jouable qui le remplace, et ce que l'admin en a décidé. Que des identifiants et des noms (ni audio, ni pochette). */
export interface AdminSubstitution {
  readonly id: number;
  readonly originalDeezerTrackId: number;
  readonly originalArtist: string;
  readonly originalTitle: string;
  readonly originalDurationSeconds: number | null;
  readonly replacementDeezerTrackId: number;
  readonly replacementArtist: string;
  readonly replacementTitle: string;
  readonly replacementDurationSeconds: number | null;
  readonly kind: SubstitutionKindName;
  readonly rejected: boolean;
  readonly decision: SubstitutionDecisionName;
  /** L'écart de durée en secondes (positif : le remplaçant dure plus) ; `null` quand l'une des durées est inconnue. */
  readonly gapSeconds: number | null;
  readonly reasons: readonly SubstitutionReason[];
  /** Les playlists où ce titre est utilisé (muet de leur pool, ou remplacé dans un de leurs défis tirés) : le remplacement est commun, le corriger les corrige toutes. */
  readonly playlists: readonly SubstitutionPlaylist[];
}

/** Une playlist qui utilise un remplacement : l'identifiant de sa fiche dans l'écran Playlists, et son titre. Jamais le déposant ni un lien. */
export interface SubstitutionPlaylist {
  readonly id: number;
  readonly title: string;
}

/** La playlist à laquelle la revue est limitée : son titre et sa taille annoncée (`null` si inconnue). */
export interface SubstitutionPlaylistFilter extends SubstitutionPlaylist {
  readonly announced: number | null;
}

/** Combien de lignes d'une playlist ont un remplacement actif (à relire, relus ou choisis), et combien ont été relus : le bandeau « 50 remplacés, 3 relus ». */
export function playlistTally(counts: SubstitutionCounts): { readonly replaced: number; readonly reviewed: number } {
  return { replaced: counts.toReview + counts.reviewed + counts.chosen, reviewed: counts.reviewed + counts.chosen };
}

/** Les files de la revue : les compteurs d'en-tête sont ces filtres ; `all` (toutes les lignes, refusées comprises) n'existe que pour une playlist. */
export type SubstitutionView = 'toReview' | 'reviewed' | 'rejected' | 'chosen' | 'all';

export interface SubstitutionFilters {
  readonly view: SubstitutionView;
  /** Ne garder que les versions proches. */
  readonly closeOnly: boolean;
  readonly text: string;
  /** L'échantillon à relire (les plus risqués d'abord, complétés au hasard) à la place de la liste paginée. */
  readonly sample: boolean;
  /** Se limiter aux titres de cette playlist (l'identifiant de sa fiche), les compteurs aussi ; `null` : toutes. */
  readonly playlist: number | null;
}

export const NO_SUBSTITUTION_FILTERS: SubstitutionFilters = { view: 'toReview', closeOnly: false, text: '', sample: false, playlist: null };

/** Les filtres d'une revue ouverte sur une playlist (ou sur toutes, avec `null`) : toutes ses lignes d'abord, pour voir ses 50 remplacements d'un coup. */
export function filtersForPlaylist(playlist: number | null): SubstitutionFilters {
  return { ...NO_SUBSTITUTION_FILTERS, playlist, view: playlist === null ? 'toReview' : 'all' };
}

/** La taille de l'échantillon que l'admin relit d'un coup. */
export const SAMPLE_SIZE = 20;

/** Les compteurs d'en-tête, indépendants des filtres. */
export interface SubstitutionCounts {
  readonly toReview: number;
  readonly reviewed: number;
  readonly rejected: number;
  readonly chosen: number;
  readonly closeVersions: number;
}

export const NO_SUBSTITUTION_COUNTS: SubstitutionCounts = { toReview: 0, reviewed: 0, rejected: 0, chosen: 0, closeVersions: 0 };

/** Le lien Deezer d'un titre (la seule façon d'écouter l'original muet : Deezer n'en donne plus d'extrait). */
export function deezerTrackUrl(id: number): string {
  return `https://www.deezer.com/track/${id}`;
}

/** Le signe d'un écart de durée (« + » : le remplaçant dure plus) ; vide pour un écart nul. */
export function gapSign(seconds: number): '+' | '-' | '' {
  if (seconds === 0) return '';
  return seconds > 0 ? '+' : '-';
}

/** Au-delà de cet écart (en secondes), le remplaçant ne dure plus le même temps que l'original : c'est le seuil des concordances partielles du moteur. */
export const LARGE_GAP_SECONDS = 10;

/** Un écart qui mérite l'œil. */
export function isLargeGap(seconds: number | null): boolean {
  return seconds !== null && Math.abs(seconds) > LARGE_GAP_SECONDS;
}

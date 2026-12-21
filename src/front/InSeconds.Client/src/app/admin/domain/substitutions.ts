/** Le type d'un remplacement : le même enregistrement (même ISRC) ou une version proche (durée et titre voisins). */
export type SubstitutionKind = 'same_isrc' | 'close_version';

/** D'où est venu le titre sans extrait. */
export type SubstitutionOrigin = 'deezer_playlist' | 'spotify_playlist' | 'hand_made' | 'catalogue';

/** Un remplacement actif d'extrait, lu par l'admin (lecture seule) : jamais d'adresse d'extrait ni de pochette. */
export interface Substitution {
  id: number;
  originalDeezerTrackId: number;
  originalArtist: string;
  originalTitle: string;
  originalDurationSeconds: number | null;
  replacementDeezerTrackId: number;
  replacementArtist: string;
  replacementTitle: string;
  replacementDurationSeconds: number | null;
  kind: SubstitutionKind;
  origin: SubstitutionOrigin;
  createdAt: Date;
}

/** Les remplacements par page de la liste. */
export const SUBSTITUTION_PAGE_SIZE = 10;

/** L'écart de durée, en secondes, entre l'original et le remplaçant ; `null` si l'une des deux est inconnue ou si elles sont égales. */
export function durationGap(s: Pick<Substitution, 'originalDurationSeconds' | 'replacementDurationSeconds'>): number | null {
  if (s.originalDurationSeconds === null || s.replacementDurationSeconds === null) return null;
  const gap = Math.abs(s.originalDurationSeconds - s.replacementDurationSeconds);
  return gap === 0 ? null : gap;
}

/** Le titre du remplaçant n'est montré que s'il diffère de l'original (sinon la ligne n'a rien à ajouter). */
export function titlesDiffer(s: Pick<Substitution, 'originalTitle' | 'replacementTitle'>): boolean {
  return s.originalTitle.trim().toLowerCase() !== s.replacementTitle.trim().toLowerCase();
}

/** Le nombre de pages d'une liste, au moins une. */
export function pageCount(total: number, size = SUBSTITUTION_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / size));
}

/** Un résultat de la recherche d'un contributeur : ce que Deezer donne d'un morceau, sans pochette (piège 47). */
export interface ContribTrack {
  readonly deezerTrackId: number;
  readonly artist: string;
  readonly title: string;
  readonly releaseYear: number | null;
  /** Adresse d'extrait signée, valable 15 minutes (piège 14). */
  readonly previewUrl: string;
  /** Déjà envoyé par ce contributeur (d'après ses propres envois). */
  readonly alreadyProposed: boolean;
  /** Déjà au catalogue (pool) : rien à proposer. */
  readonly inCatalogue: boolean;
  /** Attend déjà au sas « À valider ». Un morceau écarté n'est marqué ni ici ni ailleurs : le proposer le remet au sas. */
  readonly inSas: boolean;
}

/** Une recherche plus courte ou plus longue n'interroge pas Deezer (mêmes bornes que l'API). */
export const MIN_QUERY_LENGTH = 2;
export const MAX_QUERY_LENGTH = 100;

export function isSearchable(query: string): boolean {
  const text = query.trim();
  return text.length >= MIN_QUERY_LENGTH && query.length <= MAX_QUERY_LENGTH;
}

/** Après ce délai, l'adresse d'un extrait est redemandée : elle expire au bout de 15 minutes, on garde de la marge. */
export const PREVIEW_URL_MAX_AGE_MS = 10 * 60 * 1000;

/** « Artiste · 2003 », ou l'artiste seul quand l'année est inconnue. */
export function trackSubtitle(track: ContribTrack): string {
  return track.releaseYear === null ? track.artist : `${track.artist} · ${track.releaseYear}`;
}

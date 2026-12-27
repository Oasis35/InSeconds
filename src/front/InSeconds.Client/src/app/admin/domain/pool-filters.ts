import { PoolTrack, anyFoundRate, feedbackBalance, heardRate, heardSeconds, isLongMissing, isUsed } from './pool-track';

export type StatusFilter = 'all' | 'available' | 'used' | 'disabled';
/**
 * `missingActive` : sans extrait et pas désactivé, le nombre de la santé du catalogue (Système) ; `missing` : sans extrait, désactivés compris ;
 * `missingLong` : manquant depuis `LONG_MISSING_DAYS` jours ou plus (le couac d'une nuit n'y figure pas).
 */
export type PreviewFilter = 'all' | 'ok' | 'missing' | 'missingActive' | 'missingLong';

/** Le filtre « Sans genre » : les morceaux dont aucun genre n'est connu (jamais lus chez Deezer, ou album sans genre). */
export const GENRE_NONE = 'none';

export interface PoolFilters {
  readonly text: string;
  readonly status: StatusFilter;
  readonly preview: PreviewFilter;
  /** Un genre (son nom exact), `''` pour tous, `GENRE_NONE` pour les morceaux sans genre. */
  readonly genre: string;
}

export const NO_FILTERS: PoolFilters = {
  text: '', status: 'all', preview: 'all', genre: '',
};

export function hasActiveFilters(filters: PoolFilters): boolean {
  return filters.text !== '' || filters.status !== 'all' || filters.preview !== 'all'
    || filters.genre !== '';
}

/** Le nombre de filtres actifs hors texte : ceux que le bouton « Filtres » replie sur téléphone, compté sur le bouton. */
export function activeFieldFilterCount(filters: PoolFilters): number {
  return [filters.status !== 'all', filters.preview !== 'all', filters.genre !== ''].filter(Boolean).length;
}

export type SortColumn = 'artist' | 'title' | 'genre' | 'preview' | 'status' | 'found' | 'liveFound' | 'liveListened' | 'votes';
export type SortDirection = 'asc' | 'desc';

export interface PoolSort {
  readonly column: SortColumn;
  readonly direction: SortDirection;
}

/** Nombre de morceaux affichés par page du tableau. */
export const POOL_PAGE_SIZE = 15;

/**
 * Le texte est cherché dans l'artiste, dans le titre, et dans « artiste titre » : une recherche
 * collée (« nicki minaj starships », piège 28) ne se trouve ni dans l'un ni dans l'autre pris à
 * part, et faisait disparaître un morceau pourtant bien présent dans le pool.
 */
export function matchesText(track: Pick<PoolTrack, 'artist' | 'title'>, text: string): boolean {
  if (!text) return true;
  const artist = track.artist.toLowerCase();
  const title = track.title.toLowerCase();
  return artist.includes(text) || title.includes(text) || `${artist} ${title}`.includes(text);
}

/**
 * Le statut que montre la colonne Statut : désactivé d'abord (quel que soit l'usage), sinon utilisé ou disponible. Le filtre et
 * les compteurs suivent la même règle : « Disponible » ne liste jamais un morceau que la colonne dit « Désactivé ».
 */
export function statusOf(track: PoolTrack): Exclude<StatusFilter, 'all'> {
  if (track.isDisabled) return 'disabled';
  return isUsed(track) ? 'used' : 'available';
}

function matchesStatus(track: PoolTrack, status: StatusFilter): boolean {
  return status === 'all' || statusOf(track) === status;
}

function matchesGenre(track: PoolTrack, genre: string): boolean {
  return genre === '' || (genre === GENRE_NONE ? track.genres.length === 0 : track.genres.includes(genre));
}

function matchesPreview(track: PoolTrack, preview: PreviewFilter, now: Date): boolean {
  if (preview === 'ok') return track.preview === 'available';
  if (preview === 'missing') return track.preview === 'missing';
  if (preview === 'missingActive') return track.preview === 'missing' && !track.isDisabled;
  if (preview === 'missingLong') return isLongMissing(track, now);
  return true;
}

export function filterTracks(tracks: readonly PoolTrack[], filters: PoolFilters, now: Date = new Date()): PoolTrack[] {
  const text = filters.text.toLowerCase().trim();
  return tracks.filter(track =>
    matchesText(track, text)
    && matchesStatus(track, filters.status)
    && matchesGenre(track, filters.genre)
    && matchesPreview(track, filters.preview, now));
}

/** Ordre du tri par extrait : manquant (le plus ancien d'abord), pas encore contrôlé, disponible. */
const PREVIEW_ORDER: Readonly<Record<PoolTrack['preview'], number>> = { missing: 0, unknown: 1, available: 2 };

/**
 * La valeur du tri par extrait. Parmi les manquants, le plus ancien d'abord : l'ordre vient du jour où l'extrait a manqué, ramené sous 1
 * (un manquant sans date vient après ceux qui en ont une, avant les morceaux sans contrôle).
 */
function previewOrder(track: PoolTrack): number {
  if (track.preview !== 'missing') return PREVIEW_ORDER[track.preview];
  const since = track.previewMissingSince === null ? Number.NaN : Date.parse(track.previewMissingSince);
  return Number.isNaN(since) ? 0.99 : since / 1e14;
}

function sortValue(track: PoolTrack, column: SortColumn): string | number | null {
  switch (column) {
    case 'artist': return track.artist.toLowerCase();
    case 'title': return track.title.toLowerCase();
    case 'genre': return track.genres.length === 0 ? null : track.genres.join(', ').toLowerCase();
    case 'preview': return previewOrder(track);
    case 'status': return isUsed(track) ? 0 : 1;
    case 'found': return anyFoundRate(track);
    case 'liveFound': return heardRate(track);
    case 'liveListened': return heardSeconds(track);
    case 'votes': return feedbackBalance(track);
  }
}

/**
 * Trie sans modifier la liste reçue. Sans tri choisi, les morceaux disponibles viennent d'abord, puis ceux qui ont
 * déjà servi (tous modes confondus), chaque groupe dans l'ordre
 * reçu (artiste puis titre, côté API). Avec un tri, les morceaux désactivés vont **toujours** en fin de liste, une
 * valeur vide (jamais utilisé) vient en dernier dans les deux sens, et le tri est stable : l'ordre ci-dessus
 * départage les égalités.
 */
export function sortTracks(tracks: readonly PoolTrack[], sort: PoolSort | null): PoolTrack[] {
  const direction = sort?.direction === 'desc' ? -1 : 1;
  const byDisabled = (a: PoolTrack, b: PoolTrack) => Number(a.isDisabled) - Number(b.isDisabled);
  const byUsed = (a: PoolTrack, b: PoolTrack) => Number(isUsed(a)) - Number(isUsed(b));
  const ordered = [...tracks].sort((a, b) => byDisabled(a, b) || byUsed(a, b));
  if (!sort) return ordered;
  return ordered.sort((a, b) => {
    const disabledOrder = byDisabled(a, b);
    if (disabledOrder !== 0) return disabledOrder;
    const va = sortValue(a, sort.column);
    const vb = sortValue(b, sort.column);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === 'string' || typeof vb === 'string') return String(va).localeCompare(String(vb)) * direction;
    return (va - vb) * direction;
  });
}

/** « Les moins trouvés » : le taux de réussite croissant (les morceaux sans réponse en dernier). */
export const HARDEST_FIRST: PoolSort = { column: 'found', direction: 'asc' };

/** Un clic sur une colonne : la même colonne change de sens, une autre démarre en croissant. */
export function nextSort(current: PoolSort | null, column: SortColumn): PoolSort {
  if (current?.column === column) return { column, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  return { column, direction: 'asc' };
}

export function totalPages(count: number, pageSize = POOL_PAGE_SIZE): number {
  return Math.max(1, Math.ceil(count / pageSize));
}

/** Ramène une page (à partir de 0) dans les bornes : une page de l'adresse peut dépasser après un filtre. */
export function clampPage(page: number, count: number, pageSize = POOL_PAGE_SIZE): number {
  return Math.min(Math.max(0, Math.floor(page)), totalPages(count, pageSize) - 1);
}

export function pageOf<T>(items: readonly T[], page: number, pageSize = POOL_PAGE_SIZE): T[] {
  return items.slice(page * pageSize, (page + 1) * pageSize);
}

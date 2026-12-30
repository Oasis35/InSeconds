import { AdminSilentSearch } from './silent-search';

/** L'origine d'une playlist déposée : un lien Deezer, un lien Spotify ou Apple Music converti, ou une playlist composée à la main. */
export const ADMIN_PLAYLIST_KINDS = ['deezer', 'spotify', 'apple_music', 'hand'] as const;
export type AdminPlaylistKind = (typeof ADMIN_PLAYLIST_KINDS)[number];

/** Une playlist déposée par un joueur, telle que l'écran Playlists de l'admin la liste (un déposant et une playlist). Jamais le code du lien, ni pochette ni audio. */
export interface AdminPlaylist {
  /** L'identifiant dans l'écran : celui du défi le plus récent de la playlist. */
  id: number;
  /** Le vrai titre, même masqué aux joueurs. */
  title: string;
  /** L'admin a masqué le titre et l'image aux joueurs : ils lisent un titre générique. */
  titleMasked: boolean;
  /** Le titre que lisent les joueurs : le vrai, ou le titre générique s'il est masqué. */
  shownTitle: string;
  kind: AdminPlaylistKind;
  /** Le pseudo du déposant (un compte) ; `null` s'il est introuvable. */
  creatorPseudo: string | null;
  /** Instants ISO avec fuseau. */
  createdAt: string;
  lastPlayedAt: string | null;
  lastActivityAt: string;
  challenges: number;
  sessions: number;
  finished: number;
  abandoned: number;
  /** La taille annoncée par le service d'origine ; `null` si inconnue. */
  announced: number | null;
  playable: number | null;
  /** Les muets **sans solution** (ceux qui ont une version jouable n'en font plus partie). */
  silent: number | null;
  /** Les remplacés du **dernier tirage** seulement ; ceux de toute la playlist sont dans la fiche (`composition`). */
  replaced: number;
  sentSilent: number;
  /** La dernière vérification (de la source, ou des extraits du pool) ; `null` si jamais faite. */
  checkedAt: string | null;
  nextCheckAt: string | null;
  gone: boolean;
  /** La dernière vérification de la source date de plus de 24 h : une information, jamais un problème. */
  stale: boolean;
  /** Une version jouable de ses muets est en train d'être cherchée : leur nombre va encore baisser. */
  searching: boolean;
  /** Au moins un muet sans solution une fois la recherche finie, ou une playlist disparue. */
  problem: boolean;
}

/** L'état d'un morceau du défi le plus récent : jouable, muet (Deezer l'a dit sans extrait), ou la version jouable d'un titre muet. */
export type AdminTrackState = 'playable' | 'silent' | 'replaced';

export interface AdminChallengeTrack {
  position: number;
  artist: string;
  title: string;
  state: AdminTrackState;
  /** `same_isrc` ou `close_version` pour un titre remplacé, sinon `null`. */
  substitution: string | null;
  silentNotedAt: string | null;
}

/** L'état d'un morceau du pool : `unknown` (jamais vérifié), jouable, muet sans solution, ou muet qui a une version jouable. */
export type AdminPoolState = 'unknown' | 'playable' | 'silent' | 'replaced';

export interface AdminPoolTrack {
  artist: string;
  title: string;
  state: AdminPoolState;
  addedAt: string;
  checkedAt: string | null;
  replacementArtist: string | null;
  replacementTitle: string | null;
  replacementKind: string | null;
}

/** Un titre que la playlist ne peut pas jouer (ni extrait, ni version de remplacement) : artiste et titre, rien d'autre. */
export interface AdminMutedTrack {
  artist: string;
  title: string;
  /** `not_found` : rien chez Deezer ; `refused` : des versions refusées ; absent : pas cherché. */
  reason?: 'not_found' | 'refused';
}

/** Ce qui explique les compteurs de la fiche : annoncés = jouables + muets + doublons + titres non donnés par Deezer + titres au-delà de la limite de lecture. */
export interface AdminPlaylistComposition {
  /** Les titres sans extrait de toute la playlist qui ont une version jouable. */
  replaced: number;
  /** Leur version jouable est déjà dans la liste, ou sert à un autre titre : comptés une seule fois. */
  duplicates: number;
  /** Comptés par Deezer, mais absents de la liste qu'il donne. */
  missing: number;
  overLimit: number;
}

/** Les titres annoncés qui ne sont ni jouables, ni muets, ni absents (ces trois-là ont leur tuile) : les raisons qui comptent au moins un titre. */
export function gapReasons(c: AdminPlaylistComposition): readonly { key: 'duplicates' | 'overLimit'; count: number }[] {
  return (['duplicates', 'overLimit'] as const).map(key => ({ key, count: c[key] })).filter(r => r.count > 0);
}

/** La fiche d'une playlist : ses compteurs, les morceaux de son défi le plus récent et son pool stocké. */
export interface AdminPlaylistDetail {
  playlist: AdminPlaylist;
  tracks: readonly AdminChallengeTrack[];
  pool: readonly AdminPoolTrack[];
  /** Tous les muets sans solution, quelle que soit l'origine ; `null` quand la liste d'une playlist lue chez un service n'est pas en mémoire côté serveur (« Actualiser » la relit). */
  silent: readonly AdminMutedTrack[] | null;
  /** Le lien public de la playlist d'origine ; `null` pour une playlist faite à la main. */
  originUrl: string | null;
  /** La recherche des versions jouables de ses muets ; `null` sans muet, pour une playlist convertie (Spotify, Apple Music), ou quand la liste n'est pas en mémoire côté serveur. */
  search: AdminSilentSearch | null;
  /** `null` quand la liste n'est pas en mémoire côté serveur. */
  composition: AdminPlaylistComposition | null;
}

/** Ce que la liste montre : tout, les playlists en problème, celles que personne n'a jouées, ou celles pas vérifiées depuis plus de 24 h. */
/** Une playlist que son dernier créateur a supprimée et que l'on garde pour l'admin : aucun joueur, aucun code de lien. */
export interface AdminDeletedPlaylist {
  /** L'identifiant de la playlist chez sa source (négatif pour une playlist convertie). */
  playlistId: number;
  title: string | null;
  kind: Exclude<AdminPlaylistKind, 'hand'>;
  deletedAt: string;
  /** Quand la purge de nuit l'effacera si l'admin ne l'a pas fait avant. */
  purgeAt: string;
  announced: number | null;
  playable: number | null;
  silent: number | null;
}

export type AdminPlaylistView = 'all' | 'problems' | 'neverPlayed' | 'stale';

export interface AdminPlaylistFilters {
  text: string;
  view: AdminPlaylistView;
  origin: 'all' | AdminPlaylistKind;
  /** Un déposant (son pseudo) ; `null` pour tous. */
  owner: string | null;
}

export const NO_PLAYLIST_FILTERS: AdminPlaylistFilters = { text: '', view: 'all', origin: 'all', owner: null };

/** Minuscules, sans accent : « Léa » se retrouve en tapant « lea ». */
export function normalizeSearch(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().toLowerCase();
}

/** La liste filtrée par le texte (titre ou pseudo du déposant), la vue, l'origine et le déposant ; l'ordre de l'API est gardé. */
export function filterPlaylists(playlists: readonly AdminPlaylist[], filters: AdminPlaylistFilters): readonly AdminPlaylist[] {
  const query = normalizeSearch(filters.text);
  return playlists.filter(p => {
    if (filters.origin !== 'all' && p.kind !== filters.origin) return false;
    if (filters.owner !== null && p.creatorPseudo !== filters.owner) return false;
    if (filters.view === 'problems' && !p.problem) return false;
    if (filters.view === 'neverPlayed' && p.sessions > 0) return false;
    if (filters.view === 'stale' && !p.stale) return false;
    return !query || normalizeSearch(p.title).includes(query) || normalizeSearch(p.creatorPseudo ?? '').includes(query);
  });
}

/** Un déposant et ce qu'il a déposé : de quoi remonter à toutes les playlists de quelqu'un. */
export interface AdminPlaylistOwner {
  pseudo: string;
  playlists: number;
  problems: number;
}

/** Les déposants, ceux qui ont le plus de playlists en problème d'abord, puis le plus de playlists, puis par pseudo. Un déposant sans pseudo (introuvable) n'y figure pas. */
export function ownersOf(playlists: readonly AdminPlaylist[]): readonly AdminPlaylistOwner[] {
  const byPseudo = new Map<string, AdminPlaylistOwner>();
  for (const p of playlists) {
    if (p.creatorPseudo === null) continue;
    const owner = byPseudo.get(p.creatorPseudo) ?? { pseudo: p.creatorPseudo, playlists: 0, problems: 0 };
    owner.playlists++;
    if (p.problem) owner.problems++;
    byPseudo.set(p.creatorPseudo, owner);
  }
  return [...byPseudo.values()].sort((a, b) => b.problems - a.problems || b.playlists - a.playlists || a.pseudo.localeCompare(b.pseudo));
}

/** Ce que le journal d'une playlist a retenu d'une vérification : `source` (la playlist chez son service) ou `pool` (la liste et les extraits stockés chez nous). */
export type AdminRunScope = 'source' | 'pool';

/** Une ligne du journal : seulement les vérifications qui ont changé quelque chose. */
export interface AdminRefreshRun {
  id: number;
  /** Instant ISO avec fuseau. */
  at: string;
  scope: AdminRunScope;
  /** Demandée par l'admin (« Actualiser »). */
  forced: boolean;
  gone: boolean;
  announcedBefore: number | null;
  announcedAfter: number | null;
  playableBefore: number | null;
  playableAfter: number | null;
  silentBefore: number | null;
  silentAfter: number | null;
  /** Le nombre de morceaux dont l'état a changé. */
  changedTracks: number;
}

export type AdminChangeKind = 'added' | 'removed' | 'turned_silent' | 'playable_again' | 'replaced' | 'no_version';

export interface AdminRefreshChange {
  artist: string;
  title: string;
  kind: AdminChangeKind;
  /** La version jouable trouvée, pour un titre remplacé : « Artiste · Titre ». */
  replacement?: string;
}

export interface AdminRefreshRunDetail {
  run: AdminRefreshRun;
  changes: readonly AdminRefreshChange[];
}

/** Les listes derrière les chiffres d'une playlist : les titres muets, le dernier tirage, les morceaux ajoutés à la main et le journal des vérifications. */
export type PlaylistList = 'silent' | 'tracks' | 'pool' | 'history';

/** La liste que demande l'adresse, `null` si elle est inconnue ou si cette playlist ne l'a pas (pas de morceau ajouté à la main). */
export function playlistListOf(detail: AdminPlaylistDetail, name: string | null): PlaylistList | null {
  if (name === 'silent' || name === 'tracks' || name === 'history') return name;
  return name === 'pool' && detail.pool.length > 0 ? 'pool' : null;
}

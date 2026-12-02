import { matchesText } from './pool-filters';

/** Un joueur trouvé : jamais son email, seulement ce qui sert à le reconnaître (le pseudo) et à ouvrir sa fiche. */
export interface PlayerHit {
  readonly id: string;
  readonly pseudo: string;
}

export interface GroupHit {
  readonly id: number;
  readonly name: string;
  readonly memberCount: number;
}

export interface TrackHit {
  readonly id: number;
  readonly artist: string;
  readonly title: string;
}

/** Ce que la recherche globale lit : trois listes déjà réduites (l'adaptateur n'en garde ni email ni code d'invitation). */
export interface SearchIndex {
  readonly players: readonly PlayerHit[];
  readonly groups: readonly GroupHit[];
  readonly tracks: readonly TrackHit[];
}

export const EMPTY_INDEX: SearchIndex = { players: [], groups: [], tracks: [] };

export interface SearchResults {
  readonly players: readonly PlayerHit[];
  readonly groups: readonly GroupHit[];
  readonly tracks: readonly TrackHit[];
  /** Le nombre de résultats montrés, tous types confondus. */
  readonly total: number;
  /** Le nombre de résultats au-delà des plafonds, non montrés : la recherche invite à préciser. */
  readonly hidden: number;
}

/** Plafond par type : une liste d'écran de téléphone, pas un tableau (au-delà, on précise la recherche). */
export const MAX_HITS_PER_TYPE = 5;

/** Une recherche plus courte n'a pas de sens (un seul caractère remonterait la moitié du pool). */
export const MIN_QUERY_LENGTH = 2;

/**
 * La recherche globale de l'admin : des joueurs (pseudo), des groupes (nom) et des morceaux (artiste, titre, et « artiste titre », piège 28 :
 * le filtre du pool). Jamais l'email : un joueur ne se cherche que par son pseudo, pour qu'un résultat ne révèle pas une adresse.
 */
export function searchAdmin(index: SearchIndex, text: string): SearchResults {
  const query = text.trim().toLowerCase();
  if (query.length < MIN_QUERY_LENGTH) return { players: [], groups: [], tracks: [], total: 0, hidden: 0 };
  const players = index.players.filter(p => p.pseudo.toLowerCase().includes(query));
  const groups = index.groups.filter(g => g.name.toLowerCase().includes(query));
  const tracks = index.tracks.filter(t => matchesText(t, query));
  const shown = {
    players: players.slice(0, MAX_HITS_PER_TYPE),
    groups: groups.slice(0, MAX_HITS_PER_TYPE),
    tracks: tracks.slice(0, MAX_HITS_PER_TYPE),
  };
  const total = shown.players.length + shown.groups.length + shown.tracks.length;
  return { ...shown, total, hidden: players.length + groups.length + tracks.length - total };
}

/** Le joueur de ce pseudo (les pseudos sont uniques, sans tenir compte de la casse), pour ouvrir sa fiche depuis un membre de groupe. */
export function findPlayerByPseudo(players: readonly PlayerHit[], pseudo: string): PlayerHit | null {
  const wanted = pseudo.trim().toLowerCase();
  return wanted === '' ? null : (players.find(p => p.pseudo.toLowerCase() === wanted) ?? null);
}

/** Ce que la recherche ouvre : un joueur, un groupe ou un morceau. */
export type SearchPick =
  | { readonly kind: 'player'; readonly hit: PlayerHit }
  | { readonly kind: 'group'; readonly hit: GroupHit }
  | { readonly kind: 'track'; readonly hit: TrackHit };

/** La page et la feuille de détail que s'ouvre un résultat : `?joueur=`, `?groupe=` ou `?morceau=` (la feuille routée des pages Joueurs, Groupes, Morceaux). */
export function searchTarget(pick: SearchPick): { readonly commands: readonly string[]; readonly queryParams: Record<string, string> } {
  switch (pick.kind) {
    case 'player': return { commands: ['/admin', 'joueurs'], queryParams: { joueur: pick.hit.id } };
    case 'group': return { commands: ['/admin', 'groupes'], queryParams: { groupe: String(pick.hit.id) } };
    case 'track': return { commands: ['/admin', 'catalogue'], queryParams: { morceau: String(pick.hit.id) } };
  }
}

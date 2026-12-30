import { PlaylistImport } from './imports';

/** D'où vient une playlist de « Tes playlists » : Deezer, Spotify ou Apple Music (converties), ou composée à la main. */
export const PLAYLIST_KINDS = ['deezer', 'spotify', 'apple_music', 'hand'] as const;
export type PlaylistKind = (typeof PLAYLIST_KINDS)[number];

/** Une playlist déjà collée par le joueur : le code est celui de son défi le plus récent, celui qu'on retire de nouveau. */
export interface MyPlaylist {
  readonly code: string;
  readonly title: string;
  readonly coverUrl: string | null;
  readonly kind: PlaylistKind;
  /** Dernière partie jouée, sinon création du défi. */
  readonly lastActivityAt: Date;
  /** Les titres que Deezer annonce (relevé au dernier tirage ou à la dernière vérification), `null` : inconnu. */
  readonly announcedTracks: number | null;
  /** Le serveur a vu la playlist disparaître (supprimée ou privée) à sa dernière vérification. */
  readonly gone: boolean;
  /** Les morceaux distincts que le joueur a déjà tirés sur cette playlist. */
  readonly seenTracks?: number;
  /** Les morceaux jouables de la playlist à son dernier tirage (le « sur N » du panneau « i »), `null` : inconnu. */
  readonly playableTracks?: number | null;
  /** Les titres que Deezer annonce de plus qu'au dernier tirage, `null` : rien de nouveau. */
  readonly newTracks?: number | null;
  /** Les titres jouables (avec extrait) que la playlist a aujourd'hui, d'après la dernière lecture du serveur ; `null` : pas encore lue. */
  readonly currentPlayableTracks?: number | null;
}

/** Ce que rend la liste : les playlists, et combien de vérifications silencieuses sont parties (la liste se relit une fois quand il y en a). */
export interface MyPlaylistsView {
  readonly playlists: MyPlaylist[];
  readonly refreshing: number;
  /** Les playlists en préparation, ou dont la préparation a échoué. */
  readonly imports?: readonly PlaylistImport[];
  /** Une playlist Apple Music peut être ajoutée (interrupteur de l'admin). */
  readonly appleMusicOpen?: boolean;
}

/** Ce que dit le champ du lien : les services dont une playlist peut être ajoutée. */
export function linkPlaceholderKey(appleMusicOpen: boolean): string {
  return appleMusicOpen ? 'playlists.create.placeholderAppleMusic' : 'playlists.create.placeholder';
}

/** Le dernier tirage a échoué : la playlist a disparu (ou devenue privée), ou sa source ne répond pas. */
/** Ce qui s'arrêterait à la suppression d'une playlist : les liens déjà joués par des amis, les défis de groupe en cours, les parties d'amis effacées. */
export interface DeletionImpact {
  readonly linksPlayed: number;
  readonly groupChallenges: number;
  readonly friendSessions: number;
}

/** Rien de ce que les amis ont ne s'arrête : la confirmation simple suffit. */
export function isHarmless(impact: DeletionImpact): boolean {
  return impact.linksPlayed === 0 && impact.groupChallenges === 0 && impact.friendSessions === 0;
}

export type RepairState = 'gone' | 'down';

/** Toutes les playlists, ou seulement celles à réparer. */
export type ListView = 'all' | 'issues';

/** Au-delà de ce nombre de playlists, un champ de recherche apparaît. */
export const SEARCH_THRESHOLD = 8;

/** Combien de lignes la liste montre avant « + N autres ». */
export const PAGE_SIZE = 6;

/** Le texte sans accents ni majuscules : la recherche ne s'y trompe pas. */
export function normalized(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

export interface ListFilter {
  readonly view: ListView;
  /** Dans « Toutes », cache celles à réparer. */
  readonly hideIssues: boolean;
  readonly query: string;
}

/** Les playlists à montrer : la vue, l'interrupteur « Masquer celles à réparer », puis la recherche. */
export function filterPlaylists(all: readonly MyPlaylist[], repairs: Readonly<Record<string, RepairState>>, filter: ListFilter): MyPlaylist[] {
  const query = normalized(filter.query);
  return all.filter(p => {
    const broken = repairs[p.code] !== undefined;
    if (filter.view === 'issues' ? !broken : filter.hideIssues && broken) return false;
    return query === '' || normalized(p.title).includes(query);
  });
}

/** Combien de playlists sont à réparer. */
export function countIssues(all: readonly MyPlaylist[], repairs: Readonly<Record<string, RepairState>>): number {
  return all.filter(p => repairs[p.code] !== undefined).length;
}

const DAY_MS = 86_400_000;

/** « aujourd'hui », « hier », « il y a 3 jours », « il y a 2 mois » : l'ancienneté d'une activité. */
export function relativeDays(at: Date, now: Date, lang: string): string {
  const days = Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY_MS));
  const format = new Intl.RelativeTimeFormat(lang === 'en' ? 'en-GB' : 'fr-FR', { numeric: 'auto' });
  if (days < 30) return format.format(-days, 'day');
  if (days < 365) return format.format(-Math.floor(days / 30), 'month');
  return format.format(-Math.floor(days / 365), 'year');
}

/** À partir de ce nombre de jours, l'ancienneté d'une playlist se dit : avant, elle ne gêne pas. */
export const STALE_AFTER_DAYS = 30;

/** L'ancienneté de l'activité, seulement quand elle gêne (plus de 30 jours) ; sinon vide. */
export function staleAgo(at: Date, now: Date, lang: string): string {
  return now.getTime() - at.getTime() >= STALE_AFTER_DAYS * DAY_MS ? relativeDays(at, now, lang) : '';
}

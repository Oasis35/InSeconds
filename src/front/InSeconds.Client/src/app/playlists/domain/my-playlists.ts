/** D'où vient une playlist de « Tes playlists » : Deezer, Spotify (convertie) ou composée à la main. */
export type PlaylistKind = 'deezer' | 'spotify' | 'hand';

/** Une playlist déjà collée par le joueur : le code est celui de son défi le plus récent, celui qu'on retire de nouveau. */
export interface MyPlaylist {
  readonly code: string;
  readonly title: string;
  readonly coverUrl: string | null;
  readonly kind: PlaylistKind;
  /** Dernière partie jouée, sinon création du défi. */
  readonly lastActivityAt: Date;
  /** Les titres que Deezer annonce (relevé au dernier tirage ou à la dernière vérification), `null` : inconnu (Spotify, à la main). */
  readonly announcedTracks: number | null;
  /** Le plafond de lecture quand la playlist dépasse (seuls les premiers titres sont lus), sinon `null`. */
  readonly truncatedAt: number | null;
  /** Le serveur a vu la playlist disparaître (supprimée ou privée) à sa dernière vérification. */
  readonly gone: boolean;
  /** Les morceaux distincts que le joueur a déjà tirés sur cette playlist. */
  readonly seenTracks?: number;
  /** Les morceaux jouables de la playlist à son dernier tirage (le « sur N » de « N / M vus »), `null` : inconnu. */
  readonly playableTracks?: number | null;
  /** Les titres que Deezer annonce de plus qu'au dernier tirage, `null` : rien de nouveau. */
  readonly newTracks?: number | null;
  /** Les titres jouables (avec extrait) que la playlist a aujourd'hui, d'après la dernière lecture du serveur ; `null` : pas encore lue. */
  readonly currentPlayableTracks?: number | null;
  /** Les titres muets (sans extrait chez Deezer : jamais tirés) ; `null` : pas encore lue. */
  readonly silentTracks?: number | null;
  /** Les titres du dernier défi envoyé qui n'ont plus d'extrait chez Deezer (ils sont sautés pour les amis) ; 0 : rien à dire. */
  readonly sentSilentTracks?: number;
}

/** Ce que rend la liste : les playlists, et combien de vérifications silencieuses sont parties (la liste se relit une fois quand il y en a). */
export interface MyPlaylistsView {
  readonly playlists: MyPlaylist[];
  readonly refreshing: number;
}

/** Le dernier tirage a échoué : la playlist a disparu (ou devenue privée), ou sa source ne répond pas. */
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

/** Au-delà de ce nombre de titres sans extrait, ou de cette part de la playlist, la pastille ambre les signale. */
export const SILENT_CHIP_MIN = 5;
export const SILENT_CHIP_SHARE = 0.02;

/** Faut-il signaler les titres sans extrait ? Plus de 5, ou 2 % de la playlist : en dessous, ils ne gênent pas le tirage. */
export function shouldFlagSilent(silent: number | null | undefined, announced: number | null | undefined): boolean {
  if (!silent || silent <= 0) return false;
  return silent > SILENT_CHIP_MIN || (announced !== null && announced !== undefined && announced > 0 && silent / announced >= SILENT_CHIP_SHARE);
}

/** À partir de ce nombre de jours, l'ancienneté d'une playlist se dit : avant, elle ne gêne pas. */
export const STALE_AFTER_DAYS = 30;

/** L'ancienneté de l'activité, seulement quand elle gêne (plus de 30 jours) ; sinon vide. */
export function staleAgo(at: Date, now: Date, lang: string): string {
  return now.getTime() - at.getTime() >= STALE_AFTER_DAYS * DAY_MS ? relativeDays(at, now, lang) : '';
}

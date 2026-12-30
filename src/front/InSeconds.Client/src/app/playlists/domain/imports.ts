/** Une playlist en préparation (conversion en file sur le serveur) : d'autres passent avant, elle avance, ou elle a échoué. */
export interface PlaylistImport {
  readonly id: string;
  /** Le lien de la playlist, pour la relancer après un échec. */
  readonly link: string;
  readonly title: string;
  readonly coverUrl: string | null;
  readonly status: 'waiting' | 'preparing' | 'failed';
  /** Les morceaux déjà cherchés, sur `total`. */
  readonly done: number;
  readonly total: number;
  /** Les préparations qui passent avant celle-ci. */
  readonly ahead: number;
  /** Pour un échec : le code d'erreur du serveur (`playlists.…`). */
  readonly errorCode: string | null;
}

/** Cette playlist se prépare en file (Spotify, Apple Music : une recherche par morceau) au lieu d'être créée tout de suite. Tout lien d'Apple Music y va : le serveur dit ce qui ne va pas (bibliothèque, album). */
export function isQueuedLink(text: string): boolean {
  const input = text.trim();
  return /^spotify:playlist:/i.test(input) || /^https?:\/\/open\.spotify\.com\/(?:[^?#]*\/)?playlist\//i.test(input) || /^https?:\/\/(?:embed\.|geo\.)?music\.apple\.com\//i.test(input);
}

export function isPending(item: PlaylistImport): boolean {
  return item.status !== 'failed';
}

/** La part faite, de 0 à 1 ; `null` tant que rien n'est cherché (en attente, ou au démarrage) : l'anneau tourne alors. */
export function importRatio(item: PlaylistImport): number | null {
  return item.status === 'preparing' && item.done > 0 && item.total > 0 ? Math.min(1, item.done / item.total) : null;
}

/** La ligne d'état d'une préparation : la clé de traduction et ses valeurs. `errorKey` : le message du code d'échec, traduit par l'appelant. */
export function importStatusKey(item: PlaylistImport, errorKey: string): { readonly key: string; readonly params: Record<string, number> } {
  if (item.status === 'failed') return { key: errorKey, params: {} };
  if (item.status === 'waiting') return { key: item.ahead === 1 ? 'playlists.import.waitingOne' : 'playlists.import.waitingOther', params: { count: item.ahead } };
  return item.done > 0 ? { key: 'playlists.import.preparing', params: { done: item.done, total: item.total } } : { key: 'playlists.import.starting', params: {} };
}

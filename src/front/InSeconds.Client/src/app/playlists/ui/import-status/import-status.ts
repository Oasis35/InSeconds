import { PlaylistImport } from '../../domain/imports';

/** La ligne d'état d'une préparation : la clé de traduction et ses valeurs. */
export function importStatusKey(item: PlaylistImport): { readonly key: string; readonly params: Record<string, number> } {
  if (item.status === 'failed') return { key: `errors.${item.errorCode ?? 'playlists.spotify_unavailable'}`, params: {} };
  if (item.status === 'waiting') return { key: item.ahead === 1 ? 'playlists.import.waitingOne' : 'playlists.import.waitingOther', params: { count: item.ahead } };
  return item.done > 0 ? { key: 'playlists.import.preparing', params: { done: item.done, total: item.total } } : { key: 'playlists.import.starting', params: {} };
}

import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MyPlaylistResponse, PlaylistChallengeResponse, PlaylistImportResponse, PlaylistsClient } from '../../api/playlists/api.generated';
import { ClientInfo } from '../../core/diagnostics/client-description';
import { AppError, toAppError } from '../../core/errors/app-error';
import { CreatedChallenge, HandMadePool, LostTrack, SearchHit } from '../domain/challenge';
import { DeletionImpact, MyPlaylist, MyPlaylistsView, PLAYLIST_KINDS } from '../domain/my-playlists';
import { UnavailableTracks } from '../domain/unavailable';
import { PlaylistImport } from '../domain/imports';
import { GroupAlert, GroupChallengeDetail } from '../domain/group-alert';
import { CreatorGroup } from '../domain/play';

/** Les refus que l'écran de création connaît : ils deviennent des issues, pas des erreurs. */
const REFUSALS = ['not_allowed', 'invalid_playlist', 'playlist_not_found', 'not_enough_tracks', 'limit_reached', 'deezer_unavailable', 'spotify_unavailable', 'challenge_not_found', 'track_not_playable', 'group_not_found', 'group_challenge_active', 'group_challenge_not_found', 'not_a_hand_made_playlist', 'too_many_imports', 'apple_music_unavailable', 'apple_music_closed', 'apple_music_library_link', 'preparation_needed'] as const;
export type PlaylistsRefusal = (typeof REFUSALS)[number] | 'too_many_requests';

/** Le message de chaque issue qui n'est pas une réussite (« error » : une erreur à réessayer). */
export function launchMessageKey(kind: PlaylistsRefusal | 'error'): string {
  switch (kind) {
    case 'error': return 'playlists.create.failed';
    case 'too_many_requests': return 'errors.common.too_many_requests';
    default: return `errors.playlists.${kind}`;
  }
}

/** Ce que donne la mise en file d'une playlist. */
export type StartImportOutcome = { readonly kind: 'ok' | PlaylistsRefusal | 'error' };

/** Une création ou un nouveau tirage : réussi avec le défi, refusé pour une raison connue, ou en erreur. */
export type CreateOutcome =
  | { readonly kind: 'ok'; readonly challenge: CreatedChallenge }
  | { readonly kind: PlaylistsRefusal }
  | { readonly kind: 'error' };

/** Un nouveau tirage peut aussi remettre la playlist en préparation (`queued`) : son défi se crée en arrière-plan et apparaît dans « Tes playlists ». */
export type RedrawOutcome = CreateOutcome | { readonly kind: 'queued' };

/** Où en est la recherche des versions jouables d'une playlist : combien de titres restent, et si Deezer a coupé la recherche ; ou un refus, ou une erreur. */
export type PrepareOutcome =
  | { readonly kind: 'ok'; readonly left: number; readonly unavailable: boolean }
  | { readonly kind: PlaylistsRefusal }
  | { readonly kind: 'error' };

/** La recherche d'un morceau perdu : les résultats jouables, ou une panne (Deezer ne répond pas, trop de demandes, autre erreur). */
export type SearchOutcome =
  | { readonly kind: 'ok'; readonly hits: readonly SearchHit[] }
  | { readonly kind: 'deezer_unavailable' | 'too_many_requests' | 'error' };

/** L'enregistrement de la liste d'une playlist faite à la main : réussi, refusé pour une raison connue, ou en erreur. */
export type EditOutcome = { readonly kind: 'ok' | PlaylistsRefusal | 'error' };

/** La suppression d'une playlist : faite, refusée pour une raison connue (déjà supprimée : `challenge_not_found`), ou en erreur. */
export type DeleteOutcome = { readonly kind: 'ok' | PlaylistsRefusal | 'error' };

/** L'ajout d'un morceau retrouvé au pool : réussi, ou refusé pour une raison que l'écran dit. */
export type AddOutcome = { readonly kind: 'ok' | 'track_not_playable' | 'additions_limit_reached' | 'deezer_unavailable' | 'too_many_requests' | 'error' };

/** Un signalement de problème : parti, ou en échec avec l'erreur à dire (le joueur garde son texte). */
export type ReportOutcome = { readonly kind: 'ok' } | { readonly kind: 'failed'; readonly error: AppError };

const ADD_REFUSALS = ['track_not_playable', 'additions_limit_reached', 'deezer_unavailable'] as const;

/**
 * Adaptateur de l'API du module Playlists : seule porte d'entrée vers le client généré (`api/playlists`). Il rend des types du domaine et des
 * promesses. Le texte collé par le joueur n'est jamais gardé ni remonté.
 */
@Injectable()
export class PlaylistsApi {
  private readonly client = inject(PlaylistsClient);

  /** Crée un défi sur la playlist collée : Deezer (lien, lien court ou identifiant). Un lien Spotify ou Apple Music passe par `startImport`. */
  create(playlist: string): Promise<CreateOutcome> {
    return this.write(() => firstValueFrom(this.client.createPlaylistChallenge({ playlist: playlist.trim() })));
  }

  /** Met en préparation une playlist à convertir (Spotify, Apple Music) : le serveur répond tout de suite, le défi se crée en arrière-plan et apparaît dans « Tes playlists ». */
  startImport(playlist: string): Promise<StartImportOutcome> {
    return this.queue({ playlist: playlist.trim() });
  }

  private async queue(request: { playlist?: string; code?: string }): Promise<StartImportOutcome> {
    try {
      await firstValueFrom(this.client.startPlaylistImport(request));
      return { kind: 'ok' };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }

  /** Les préparations et leur avancement ; `null` si la lecture échoue. */
  async imports(): Promise<readonly PlaylistImport[] | null> {
    try {
      const response = await firstValueFrom(this.client.getPlaylistImports());
      return response.imports.map(toImport);
    } catch {
      return null;
    }
  }

  /** Retire une préparation (en file, en cours ou en échec) ; `false` si elle n'a pas pu l'être. Déjà disparue : c'est fait. */
  async deleteImport(id: string): Promise<boolean> {
    try {
      await firstValueFrom(this.client.deletePlaylistImport(id));
      return true;
    } catch (error) {
      return (await toAppError(error)).code === 'playlists.import_not_found';
    }
  }

  /** Pas assez de titres jouables : lit la playlist et cherche, par lots, la version jouable de ses titres sans extrait ; à rappeler tant qu'il en reste (`left` > 0). Ne crée rien. */
  async prepare(playlist: string): Promise<PrepareOutcome> {
    try {
      const response = await firstValueFrom(this.client.preparePlaylist({ playlist: playlist.trim() }));
      return { kind: 'ok', left: response.left, unavailable: response.unavailable };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }

  /** Crée un défi sur une playlist composée à la main : les morceaux choisis (identifiants Deezer) et un nom facultatif. */
  createHandMade(title: string, deezerTrackIds: readonly number[]): Promise<CreateOutcome> {
    const name = title.trim();
    return this.write(() => firstValueFrom(this.client.createHandMadePlaylistChallenge({ title: name === '' ? undefined : name, deezerTrackIds: [...deezerTrackIds] })));
  }

  /** La liste d'une playlist faite à la main (pour la modifier), ou `null` si elle n'est pas lisible (pas la sienne, pas faite à la main, panne). */
  async handMadePool(code: string): Promise<HandMadePool | null> {
    try {
      const response = await firstValueFrom(this.client.getHandMadePool(code));
      return { title: response.title, tracks: response.tracks.map(t => ({ deezerTrackId: t.deezerTrackId, artist: t.artist, title: t.title, silent: t.silent })) };
    } catch {
      return null;
    }
  }

  /** Remplace toute la liste d'une playlist faite à la main (et son nom si `title` n'est pas vide) ; les défis déjà envoyés ne changent pas. */
  async editHandMadePool(code: string, title: string, deezerTrackIds: readonly number[]): Promise<EditOutcome> {
    const name = title.trim();
    try {
      await firstValueFrom(this.client.editHandMadePool(code, { title: name === '' ? undefined : name, deezerTrackIds: [...deezerTrackIds] }));
      return { kind: 'ok' };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }

  /** Ce qui s'arrêterait si le joueur supprimait cette playlist (liens déjà joués par des amis, défis de groupe en cours, parties d'amis) ; `null` si la lecture échoue. */
  async deletionImpact(code: string): Promise<DeletionImpact | null> {
    try {
      const response = await firstValueFrom(this.client.getPlaylistDeletionImpact(code));
      return { linksPlayed: response.linksPlayed, groupChallenges: response.groupChallenges, friendSessions: response.friendSessions };
    } catch {
      return null;
    }
  }

  /** Supprime la playlist du joueur (ses défis, ses parties, ses ajouts) ; ce que la source garde sans joueur reste pour l'admin. */
  async deletePlaylist(code: string): Promise<DeleteOutcome> {
    try {
      await firstValueFrom(this.client.deletePlaylist(code));
      return { kind: 'ok' };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }

  /** Les défis de groupe du joueur (ses groupes seulement : ouverts, envoyés par lui, terminés depuis moins de 7 jours) ; `null` si la lecture échoue : le bloc reste caché. */
  async groupChallenges(): Promise<readonly GroupAlert[] | null> {
    try {
      const response = await firstValueFrom(this.client.getPlaylistGroupChallenges());
      return response.challenges.map(c => ({
        code: c.code, title: c.title, creatorPseudo: c.creatorPseudo ?? null, groupName: c.groupName, memberCount: c.memberCount, playedCount: c.playedCount,
        myScore: c.myScore ?? null, myRank: c.myRank ?? null, groupId: c.groupId, isMine: c.isMine, isActive: c.isActive, expiresAt: new Date(c.expiresAt), endedAt: c.endedAt ? new Date(c.endedAt) : null, playedBy: c.playedBy,
      }));
    } catch {
      return null;
    }
  }

  /** Les groupes du créateur de ce défi (les siens seulement), pour « Défier un groupe » ; `null` si la lecture échoue : le bouton reste caché. */
  async creatorGroups(code: string): Promise<readonly CreatorGroup[] | null> {
    try {
      const response = await firstValueFrom(this.client.getPlaylistCreatorGroups(code));
      return response.groups.map(g => ({ groupId: g.groupId, name: g.name, busy: g.busy, proposed: g.proposed }));
    } catch {
      return null;
    }
  }

  /** « Défier ce groupe » : propose le défi à un groupe du créateur. Un refus connu est une issue (le groupe a déjà un défi, il n'existe plus), pas une erreur. */
  async challengeGroup(code: string, groupId: number): Promise<{ readonly kind: 'ok' | PlaylistsRefusal | 'error' }> {
    try {
      await firstValueFrom(this.client.openPlaylistGroupChallenge(code, groupId));
      return { kind: 'ok' };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }

  /** Le détail d'un défi de groupe, pour tout membre du groupe (les dates arrivent en texte JSON : le client généré ne les convertit pas) ; `null` si la lecture échoue ou si le défi n'est plus suivable : la feuille le dit. */
  async groupChallengeDetail(code: string, groupId: number): Promise<GroupChallengeDetail | null> {
    try {
      const detail = await firstValueFrom(this.client.getPlaylistGroupChallengeDetail(code, groupId));
      return {
        groupName: detail.groupName, expiresAt: new Date(detail.expiresAt), endedAt: detail.endedAt ? new Date(detail.endedAt) : null, isActive: detail.isActive, isMine: detail.isMine, memberCount: detail.memberCount, playedCount: detail.playedCount,
        members: detail.members?.map(m => ({ pseudo: m.pseudo, played: m.played, score: m.score ?? null, isMe: m.isMe })) ?? null,
      };
    } catch {
      return null;
    }
  }

  /** « Annuler le défi » : le créateur clôt le défi de son groupe avant la fin prévue. Sans effet sur un défi déjà clos. */
  async endGroupChallenge(code: string, groupId: number): Promise<{ readonly kind: 'ok' | PlaylistsRefusal | 'error' }> {
    try {
      await firstValueFrom(this.client.endPlaylistGroupChallenge(code, groupId));
      return { kind: 'ok' };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }

  /**
   * « Tirer 5 autres » : un nouveau défi, un nouveau lien, sur la même playlist. Réservé au créateur du défi. Quand le serveur ne garde plus la liste d'une playlist trop longue
   * à convertir sur place (Apple Music), elle repart en préparation.
   */
  async redraw(code: string): Promise<RedrawOutcome> {
    const outcome = await this.write(() => firstValueFrom(this.client.redrawPlaylistChallenge(code)));
    if (outcome.kind !== 'preparation_needed') return outcome;
    const queued = await this.queue({ code });
    return { kind: queued.kind === 'ok' ? 'queued' : queued.kind };
  }

  /** « Tes playlists » : les playlists déjà collées, la plus récemment active d'abord ; `null` si la lecture échoue (l'écran retombe sur le formulaire). */
  async mine(): Promise<MyPlaylistsView | null> {
    try {
      const response = await firstValueFrom(this.client.getMyPlaylists());
      return { playlists: response.playlists.map(toMyPlaylist), refreshing: response.refreshing ?? 0, imports: (response.imports ?? []).map(toImport), appleMusicOpen: response.appleMusicOpen ?? false };
    } catch {
      return null;
    }
  }

  /** Les titres d'une playlist du joueur qui ne sortiront pas dans le jeu ; `null` si la lecture échoue : le « i » garde le reste. */
  async unavailable(code: string): Promise<UnavailableTracks | null> {
    try {
      const response = await firstValueFrom(this.client.getUnavailablePlaylistTracks(code));
      return {
        tracks: response.tracks?.map(t => ({ artist: t.artist, title: t.title, canFind: t.canFind })) ?? null,
        announcedTracks: response.announcedTracks ?? null, sourceCapped: response.sourceCapped,
      };
    } catch {
      return null;
    }
  }

  /** Cherche chez Deezer un morceau à ajouter à la place d'un perdu. Le texte cherché n'est ni gardé ni journalisé. */
  async search(code: string, query: string): Promise<SearchOutcome> {
    try {
      const response = await firstValueFrom(this.client.searchPlaylistTracks(code, query.trim()));
      return { kind: 'ok', hits: response.hits.map(h => ({ deezerTrackId: h.deezerTrackId, artist: h.artist, title: h.title, previewUrl: h.previewUrl })) };
    } catch (error) {
      const code2 = (await toAppError(error)).code;
      if (code2 === 'common.too_many_requests') return { kind: 'too_many_requests' };
      return { kind: code2 === 'playlists.deezer_unavailable' ? 'deezer_unavailable' : 'error' };
    }
  }

  /** Cherche chez Deezer un morceau à mettre dans une playlist faite à la main. Le texte cherché n'est ni gardé ni journalisé. */
  async searchTracks(query: string): Promise<SearchOutcome> {
    try {
      const response = await firstValueFrom(this.client.searchHandMadeTracks(query.trim()));
      return { kind: 'ok', hits: response.hits.map(h => ({ deezerTrackId: h.deezerTrackId, artist: h.artist, title: h.title, previewUrl: h.previewUrl })) };
    } catch (error) {
      const failure = (await toAppError(error)).code;
      if (failure === 'common.too_many_requests') return { kind: 'too_many_requests' };
      return { kind: failure === 'playlists.deezer_unavailable' ? 'deezer_unavailable' : 'error' };
    }
  }

  /** Ajoute `hit` au pool des prochains tirages, à la place du morceau perdu `lost` (tel que son service le nomme). */
  async addTrack(code: string, hit: SearchHit, lost: LostTrack): Promise<AddOutcome> {
    try {
      await firstValueFrom(this.client.addPlaylistTrack(code, { deezerTrackId: hit.deezerTrackId, sourceArtist: lost.artist, sourceTitle: lost.title }));
      return { kind: 'ok' };
    } catch (error) {
      const failure = (await toAppError(error)).code;
      if (failure === 'common.too_many_requests') return { kind: 'too_many_requests' };
      return { kind: ADD_REFUSALS.find(refusal => failure === `playlists.${refusal}`) ?? 'error' };
    }
  }

  /** Signale un problème sur la playlist de ce défi (créateur seulement) : un mail part tout de suite à l'éditeur, rien n'est gardé. */
  async report(code: string, message: string, client: ClientInfo): Promise<ReportOutcome> {
    try {
      await firstValueFrom(this.client.reportPlaylistProblem(code, { message: message.trim(), client: { ...client } }));
      return { kind: 'ok' };
    } catch (error) {
      return { kind: 'failed', error: await toAppError(error) };
    }
  }

  private async write(call: () => Promise<PlaylistChallengeResponse>): Promise<CreateOutcome> {
    try {
      return { kind: 'ok', challenge: toChallenge(await call()) };
    } catch (error) {
      return { kind: (await refusalOf(error)) ?? 'error' };
    }
  }
}

async function refusalOf(error: unknown): Promise<PlaylistsRefusal | null> {
  const code = (await toAppError(error)).code;
  if (code === 'common.too_many_requests') return 'too_many_requests';
  return REFUSALS.find(refusal => code === `playlists.${refusal}`) ?? null;
}

function toChallenge(response: PlaylistChallengeResponse): CreatedChallenge {
  return {
    code: response.code, title: response.playlistTitle, coverUrl: response.playlistCoverUrl ?? null,
    playableTracks: response.playableTracks, seenTracks: response.seenTracks, smallPlaylist: response.smallPlaylist,
    truncatedFrom: response.truncatedFrom ?? null, truncatedAt: response.truncatedAt ?? null,
  };
}

function toImport(row: PlaylistImportResponse): PlaylistImport {
  const status = row.status === 'waiting' || row.status === 'failed' ? row.status : 'preparing';
  return { id: row.id, link: row.link, title: row.title, coverUrl: row.coverUrl ?? null, status, done: row.done, total: row.total, ahead: row.ahead ?? 0, errorCode: row.errorCode ?? null };
}

function toMyPlaylist(row: MyPlaylistResponse): MyPlaylist {
  const kind = PLAYLIST_KINDS.find(known => known === row.kind) ?? 'deezer';
  return {
    code: row.code, title: row.title, coverUrl: row.coverUrl ?? null, kind, lastActivityAt: new Date(row.lastActivityAt),
    announcedTracks: row.announcedTracks ?? null, gone: row.gone ?? false,
    seenTracks: row.seenTracks ?? 0, playableTracks: row.playableTracks ?? null, newTracks: row.newTracks ?? null,
    currentPlayableTracks: row.currentPlayableTracks ?? null,
  };
}

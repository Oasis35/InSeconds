import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  AdminChallengeTrackResponse, AdminDeletedPlaylistResponse, AdminPlaylistDayResponse, AdminPlaylistDetailResponse, AdminPlaylistResponse, AdminPoolTrackResponse, AdminRefreshRunResponse, AdminSilentSearchResponse, PlaylistComposition, PlaylistsClient,
} from '../../api/playlists/api.generated';
import {
  AdminChangeKind, AdminChallengeTrack, AdminDeletedPlaylist, AdminPlaylist, AdminPlaylistComposition, AdminPlaylistDetail, AdminPlaylistKind, AdminPoolState, AdminPoolTrack, AdminRefreshRun, AdminRefreshRunDetail, AdminRunScope, AdminTrackState,
} from '../domain/admin-playlist';
import { ModeActivity, ModeDay } from '../domain/mode-activity';
import { PlayerPlaylists } from '../domain/player-modes';
import { toGameStatus } from '../domain/registered-player';
import { AdminSearchState, AdminSilentSearch } from '../domain/silent-search';

/**
 * Adaptateur de l'écran Playlists de l'admin : seule porte vers le client généré de Playlists pour les routes admin (la relance, le masque d'un titre et l'effacement d'une playlist supprimée sont les seules écritures). Rend des types
 * du domaine ; les erreurs sont celles du client (`toAppError`).
 */
@Injectable()
export class AdminPlaylistsApi {
  private readonly client = inject(PlaylistsClient);

  /** Les playlists déposées, la plus récemment active d'abord (l'ordre vient de l'API, mille au plus). */
  async list(): Promise<AdminPlaylist[]> {
    return (await firstValueFrom(this.client.listAdminPlaylists())).playlists.map(toPlaylist);
  }

  /** La fréquentation des défis sur playlist, jour par jour. */
  async activity(): Promise<ModeActivity> {
    const activity = await firstValueFrom(this.client.getAdminPlaylistActivity());
    return { today: toModeDay(activity.today), days: activity.days.map(toModeDay) };
  }

  /** Ce qu'un joueur a créé et joué ; 404 `common.not_found` si le joueur n'existe plus. */
  async forPlayer(playerId: string): Promise<PlayerPlaylists> {
    const found = await firstValueFrom(this.client.getAdminPlayerPlaylists(playerId));
    return {
      created: found.created,
      games: found.sessions,
      atOthers: found.atOthers,
      playlists: found.playlists.map(p => ({ id: p.id, title: p.title, challenges: p.challenges, games: p.sessions })),
      recent: found.games.map(g => ({ title: g.title, creator: g.creatorPseudo ?? null, startedAt: iso(g.startedAt), status: toGameStatus(g.status), score: g.score ?? null })),
    };
  }

  /** Les playlists supprimées par leur dernier créateur, la plus récemment supprimée d'abord. */
  async deleted(): Promise<AdminDeletedPlaylist[]> {
    return (await firstValueFrom(this.client.listAdminDeletedPlaylists())).playlists.map(toDeleted);
  }

  /** Efface pour de bon une playlist supprimée ; 404 `playlists.deleted_playlist_not_found` (déjà effacée, ou un joueur l'a déposée de nouveau). */
  async eraseDeleted(playlistId: number): Promise<void> {
    await firstValueFrom(this.client.deleteAdminDeletedPlaylist(playlistId));
  }

  /** Relance la vérification de cette seule playlist (mise en file côté serveur) ; 429 `playlists.refresh_too_soon`, 503 `playlists.refresh_busy`. */
  async refresh(id: number): Promise<void> {
    await firstValueFrom(this.client.refreshAdminPlaylist(id));
  }

  /** Masque aux joueurs le titre et l'image de la playlist, ou les rétablit. */
  async setTitleMasked(id: number, masked: boolean): Promise<void> {
    await firstValueFrom(masked ? this.client.maskAdminPlaylistTitle(id) : this.client.unmaskAdminPlaylistTitle(id));
  }

  /** Le journal de la playlist : ses vérifications qui ont changé quelque chose, la plus récente d'abord. */
  async history(id: number): Promise<AdminRefreshRun[]> {
    return (await firstValueFrom(this.client.getAdminPlaylistHistory(id))).runs.map(toRun);
  }

  /** Une ligne du journal avec les morceaux dont l'état a changé ; 404 `playlists.challenge_not_found`. */
  async run(id: number, runId: number): Promise<AdminRefreshRunDetail> {
    const detail = await firstValueFrom(this.client.getAdminPlaylistRun(id, runId));
    return { run: toRun(detail.run), changes: detail.changes.map(c => ({
      artist: c.artist, title: c.title, kind: c.kind as AdminChangeKind,
      replacement: c.replacementArtist && c.replacementTitle ? `${c.replacementArtist} · ${c.replacementTitle}` : undefined,
    })) };
  }

  /** La fiche d'une playlist (n'importe lequel de ses défis la désigne) ; 404 `playlists.challenge_not_found`. */
  async find(id: number): Promise<AdminPlaylistDetail> {
    const detail: AdminPlaylistDetailResponse = await firstValueFrom(this.client.getAdminPlaylist(id));
    return { playlist: toPlaylist(detail.playlist), tracks: detail.tracks.map(toTrack), pool: detail.pool.map(toPoolTrack),
      silent: detail.silent ? detail.silent.map(t => ({ artist: t.artist, title: t.title, reason: (t.reason ?? undefined) as 'not_found' | 'refused' | undefined })) : null, originUrl: detail.originUrl ?? null,
      search: detail.search ? toSearch(detail.search) : null,
      composition: detail.composition ? toComposition(detail.composition) : null };
  }
}

function toModeDay(d: AdminPlaylistDayResponse): ModeDay {
  return { day: iso(d.date).slice(0, 10), games: d.started, finished: d.finished, players: d.players, extra: d.created };
}

function toDeleted(p: AdminDeletedPlaylistResponse): AdminDeletedPlaylist {
  return {
    playlistId: p.playlistId, title: p.title ?? null, kind: p.kind === 'spotify' ? 'spotify' : 'deezer', deletedAt: iso(p.deletedAt), purgeAt: iso(p.purgeAt),
    announced: p.announced ?? null, playable: p.playable ?? null, silent: p.silent ?? null,
  };
}

function iso(value: Date | string): string {
  return typeof value === 'string' ? value : value.toISOString();
}

function toPlaylist(p: AdminPlaylistResponse): AdminPlaylist {
  return {
    id: p.id,
    title: p.title,
    titleMasked: p.titleMasked,
    shownTitle: p.shownTitle,
    kind: p.kind as AdminPlaylistKind,
    creatorPseudo: p.creatorPseudo ?? null,
    createdAt: iso(p.createdAt),
    lastPlayedAt: p.lastPlayedAt ? iso(p.lastPlayedAt) : null,
    lastActivityAt: iso(p.lastActivityAt),
    challenges: p.challenges,
    sessions: p.sessions,
    finished: p.finished,
    abandoned: p.abandoned,
    announced: p.announced ?? null,
    playable: p.playable ?? null,
    silent: p.silent ?? null,
    replaced: p.replaced,
    sentSilent: p.sentSilent,
    checkedAt: p.checkedAt ? iso(p.checkedAt) : null,
    nextCheckAt: p.nextCheckAt ? iso(p.nextCheckAt) : null,
    gone: p.gone,
    stale: p.stale,
    searching: p.searching,
    problem: p.problem,
  };
}

function toComposition(c: PlaylistComposition): AdminPlaylistComposition {
  return { replaced: c.replaced, duplicates: c.duplicates, missing: c.missing, overLimit: c.overLimit };
}

function toSearch(s: AdminSilentSearchResponse): AdminSilentSearch {
  return { replaced: s.replaced, withoutVersion: s.withoutVersion, left: s.left, state: s.state as AdminSearchState, since: s.since ? iso(s.since) : null };
}

function toTrack(t: AdminChallengeTrackResponse): AdminChallengeTrack {
  return {
    position: t.position, artist: t.artist, title: t.title, state: t.state as AdminTrackState, substitution: t.substitution ?? null,
    silentNotedAt: t.silentNotedAt ? iso(t.silentNotedAt) : null,
  };
}

function toPoolTrack(t: AdminPoolTrackResponse): AdminPoolTrack {
  return {
    artist: t.artist, title: t.title, state: t.state as AdminPoolState, addedAt: iso(t.addedAt), checkedAt: t.checkedAt ? iso(t.checkedAt) : null,
    replacementArtist: t.replacementArtist ?? null, replacementTitle: t.replacementTitle ?? null, replacementKind: t.replacementKind ?? null,
  };
}

function toRun(r: AdminRefreshRunResponse): AdminRefreshRun {
  return {
    id: r.id,
    at: iso(r.at),
    scope: r.scope as AdminRunScope,
    forced: r.forced,
    gone: r.gone,
    announcedBefore: r.announcedBefore ?? null,
    announcedAfter: r.announcedAfter ?? null,
    playableBefore: r.playableBefore ?? null,
    playableAfter: r.playableAfter ?? null,
    silentBefore: r.silentBefore ?? null,
    silentAfter: r.silentAfter ?? null,
    changedTracks: r.changedTracks,
  };
}

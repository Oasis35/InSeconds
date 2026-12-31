import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import {
  CandidateItem, CandidateVideoDetail, VideoPreview, VoteHistoryItem, CatalogueClient, CheckedPlaylist as ApiCheckedPlaylist, ContributorResponse, DeezerTrackResult, FollowedPlaylistItem, ProposalHistoryItem, RecheckedTrack, SourcesResponse, TrackListItem, TrackModeUsage,
} from '../../api/catalogue/api.generated';
import { toAppError } from '../../core/errors/app-error';
import { ArtistTrack, Candidate, CandidatePriority, CandidateSort, CandidateSource, CandidateStatus } from '../domain/candidates';
import { CandidateVideos, ClipState, VideoDetail, VideoOutcome, VideoRefusal } from '../domain/videos';
import { CheckedPlaylist, FollowedPlaylist, Sources } from '../domain/sources';
import { Contributor, ContributionsSummary, GivenVote, VoteChoice, VotesSummary, Proposal, ProposalOutcome } from '../domain/contributions';
import { DeezerResult, ModeUsage, PoolTheme, PoolTrack, PreviewRecheckResult, PreviewState, ThemeAssignment } from '../domain/pool-track';

/**
 * Adaptateur de l'API du module Catalogue : seule porte d'entrée vers le client généré
 * (`api/catalogue`). Il rend des types du domaine et des promesses ; les erreurs sont celles du
 * client (`toAppError` sait les lire).
 */
@Injectable()
export class CatalogueApi {
  private readonly client = inject(CatalogueClient);

  /** Le pool entier, par artiste puis titre, avec ce que chaque mode en a fait. */
  async listTracks(): Promise<PoolTrack[]> {
    return (await firstValueFrom(this.client.listTracks())).map(toPoolTrack);
  }

  async addTrack(deezerTrackId: number): Promise<void> {
    await firstValueFrom(this.client.addTrack({ deezerTrackId }));
  }

  /** `genre` : absent, les genres ne changent pas ; vide, le genre saisi est retiré ; sinon il remplace ceux du morceau. */
  async renameTrack(id: number, artist: string, title: string, genre?: string, altTitles?: readonly string[]): Promise<void> {
    await firstValueFrom(this.client.renameTrack(id, { artist, title, genre, altTitles: altTitles ? [...altTitles] : undefined }));
  }

  async setTrackDisabled(id: number, isDisabled: boolean): Promise<void> {
    await firstValueFrom(this.client.setTrackDisabled(id, { isDisabled }));
  }

  /**
   * Demande à Deezer l'extrait de ces morceaux (30 au plus par appel) et enregistre l'état tout de suite. Un morceau sur lequel Deezer n'a pas
   * répondu garde son état (`answered` faux).
   */
  async recheckPreviews(ids: readonly number[]): Promise<PreviewRecheckResult[]> {
    return (await firstValueFrom(this.client.recheckTrackPreviews({ trackIds: [...ids] }))).tracks.map(toRecheckResult);
  }

  async deleteTrack(id: number): Promise<void> {
    await firstValueFrom(this.client.deleteTrack(id));
  }

  /** La liste des thèmes de l'admin, avec le nombre de morceaux de chacun. */
  async listThemes(): Promise<PoolTheme[]> {
    return (await firstValueFrom(this.client.listThemes())).map(t => ({ id: t.id, name: t.name, trackCount: t.trackCount, icon: t.icon ?? null }));
  }

  async addTheme(name: string): Promise<void> {
    await firstValueFrom(this.client.addTheme({ name }));
  }

  async renameTheme(id: number, name: string): Promise<void> {
    await firstValueFrom(this.client.renameTheme(id, { name }));
  }

  /** Donne une icône au thème ; `null` la retire. */
  async setThemeIcon(id: number, icon: string | null): Promise<void> {
    await firstValueFrom(this.client.setThemeIcon(id, { icon: icon ?? undefined }));
  }

  async deleteTheme(id: number): Promise<void> {
    await firstValueFrom(this.client.deleteTheme(id));
  }

  /** Vide le thème : le retire de tous les morceaux qui l'ont, en une transaction ; rend le nombre de liens retirés. */
  async clearTheme(id: number): Promise<number> {
    return (await firstValueFrom(this.client.clearTheme(id))).removed;
  }

  /** Remplace les thèmes d'un morceau (jamais de saisie libre : des thèmes de la liste). */
  async setTrackThemes(id: number, themeIds: readonly number[]): Promise<void> {
    await firstValueFrom(this.client.setTrackThemes(id, { themeIds: [...themeIds] }));
  }

  /** Ajoute des morceaux à des thèmes en une requête, sans rien retirer (un lien déjà là est ignoré) ; rend le nombre de liens créés. */
  async assignTracksToThemes(assignments: readonly ThemeAssignment[]): Promise<number> {
    const result = await firstValueFrom(this.client.assignTracksToThemes({
      assignments: assignments.map(a => ({ themeId: a.themeId, trackIds: [...a.trackIds] })),
    }));
    return result.added;
  }

  /** Les morceaux à comparer à un candidat : ceux de son artiste au pool, et ses proches au sas. */
  async candidateArtistTracks(id: number): Promise<ArtistTrack[]> {
    const { tracks } = await firstValueFrom(this.client.getCandidateArtistTracks(id));
    return tracks.map(t => ({
      id: t.id, deezerTrackId: t.deezerTrackId, artist: t.artist, title: t.title, releaseYear: t.releaseYear ?? null,
      match: t.match === 'title' || t.match === 'recording' ? t.match : null, inSas: t.inSas, usageCount: t.usageCount,
      lastUsedDate: t.lastUsedDate ? toDay(t.lastUsedDate) : null,
    }));
  }

  /** Le sas « À valider » : tous les candidats (écartés compris), sans l'adresse d'un extrait (elle expire : voir `candidatePreviewUrl`). */
  async listCandidates(sort: CandidateSort = 'default'): Promise<Candidate[]> {
    return (await firstValueFrom(this.client.listCandidates(sort === 'default' ? undefined : sort))).map(toCandidate);
  }

  /** Remet à la lecture les candidats dont les fans de l'artiste sont vides (« Relire les fans ») ; rend leur nombre, la lecture se fait en arrière-plan. */
  async rereadCandidateFans(): Promise<number> {
    return (await firstValueFrom(this.client.rereadCandidateFans())).count;
  }

  /** Relance la lecture chez Deezer des candidats pas encore lus ; rend leur nombre. */
  async rereadCandidates(): Promise<number> {
    return (await firstValueFrom(this.client.rereadCandidates())).count;
  }

  /** Écarte des candidats (ou les remet dans la liste : `dismissed` faux). */
  async dismissCandidates(candidateIds: readonly number[], dismissed: boolean): Promise<void> {
    await firstValueFrom(this.client.dismissCandidates({ candidateIds: [...candidateIds], dismissed }));
  }

  /** Demande l'ajout au pool ; il se fait en arrière-plan, par lots espacés. Rend ce qui est parti et ce qui ne pouvait pas. */
  async addCandidates(candidateIds: readonly number[]): Promise<{ queued: number; skipped: number }> {
    const result = await firstValueFrom(this.client.addCandidates({ candidateIds: [...candidateIds] }));
    return { queued: result.queued, skipped: result.skipped };
  }

  /** Soumet ces candidats au vote des contributeurs (`open` vrai) ou les en retire (leurs voix restent) ; rend ce qui a changé et ce qui a été ignoré. */
  async submitCandidatesToVote(candidateIds: readonly number[], open: boolean): Promise<{ changed: number; skipped: number }> {
    const result = await firstValueFrom(this.client.submitCandidatesToVote({ candidateIds: [...candidateIds], open }));
    return { changed: result.changed, skipped: result.skipped };
  }

  /**
   * Envoie un morceau de la recherche Deezer au vote des contributeurs : il est relu chez Deezer, déposé au sas s'il n'y est pas, puis ouvert
   * au vote. Dit si le morceau vient d'être déposé.
   */
  async sendTrackToVote(deezerTrackId: number): Promise<{ created: boolean }> {
    const result = await firstValueFrom(this.client.sendTrackToVote({ deezerTrackId }));
    return { created: result.created };
  }

  /** Le nombre de morceaux au vote ; les seuils du vote se règlent dans la page Réglages. */
  async getVotesSummary(): Promise<VotesSummary> {
    return await firstValueFrom(this.client.getVotesSummary());
  }

  /** Tout l'écran « Sources » : playlists suivies, répartition du pool par années, rythme. */
  async getSources(): Promise<Sources> {
    return toSources(await firstValueFrom(this.client.getSources()));
  }

  /** Lit la playlist collée (lien ou identifiant) chez Deezer, sans la suivre. */
  async checkPlaylist(input: string): Promise<CheckedPlaylist> {
    return toCheckedPlaylist(await firstValueFrom(this.client.checkPlaylist({ input })));
  }

  async followPlaylist(input: string): Promise<FollowedPlaylist> {
    return toFollowedPlaylist(await firstValueFrom(this.client.followPlaylist({ input })));
  }

  async unfollowPlaylist(playlistId: number): Promise<void> {
    await firstValueFrom(this.client.unfollowPlaylist(playlistId));
  }

  /** Lance un passage de suggestion en arrière-plan ; rend faux si l'interrupteur est fermé (rien n'est parti). */
  async runSuggestions(): Promise<boolean> {
    return (await firstValueFrom(this.client.runSuggestions())).started;
  }

  /** Met en file la vérification des années par MusicBrainz ; rend le nombre de morceaux du pool mis en file. */
  async verifyMusicBrainz(): Promise<number> {
    return (await firstValueFrom(this.client.verifyMusicBrainz())).queued;
  }

  /** Les vidéos YouTube retenues, par candidat (une vidéo absente a disparu de YouTube) ; `configured` faux : rien de YouTube à l'écran. */
  async listVideos(): Promise<CandidateVideos> {
    const response = await firstValueFrom(this.client.listCandidateVideos());
    return {
      configured: response.configured,
      unavailable: response.unavailable,
      items: response.items.map(item => ({ candidateId: item.candidateId, video: toVideoDetail(item) })),
    };
  }

  /** Lit un lien collé chez YouTube pour l'aperçu, sans rien enregistrer. Un refus attendu (lien invalide, introuvable, YouTube absent) est rendu, pas levé. */
  previewVideo(value: string): Promise<VideoOutcome<VideoDetail>> {
    return attempt(async () => toVideoDetail(await firstValueFrom(this.client.previewVideo({ value }))));
  }

  /** Retient la vidéo d'un lien collé pour un candidat. Mêmes refus attendus qu'à l'aperçu. */
  setVideo(candidateId: number, value: string): Promise<VideoOutcome<VideoDetail>> {
    return attempt(async () => toVideoDetail(await firstValueFrom(this.client.setCandidateVideo(candidateId, { value }))));
  }

  async removeVideo(candidateId: number): Promise<void> {
    await firstValueFrom(this.client.removeCandidateVideo(candidateId));
  }

  /** Lance la recherche des clips des candidats en attente ; rend le nombre traité, ou le refus (quota épuisé, clé absente). */
  findClips(): Promise<VideoOutcome<number>> {
    return attempt(async () => (await firstValueFrom(this.client.findClips())).count);
  }

  /** L'état de l'interrupteur des propositions des contributeurs et ce qui s'est passé cette semaine. */
  async getContributionsSummary(): Promise<ContributionsSummary> {
    return await firstValueFrom(this.client.getContributionsSummary());
  }

  /** La fiche d'un contributeur : ses propositions comptées par décision, les 200 dernières datées. */
  async getContributor(playerId: string): Promise<Contributor> {
    return toContributor(await firstValueFrom(this.client.getContributor(playerId)));
  }

  async candidatePreviewUrl(id: number): Promise<string> {
    return (await firstValueFrom(this.client.getCandidatePreview(id))).url;
  }

  /** Recherche chez Deezer, titres bruts (ce qui deviendra le titre du morceau). */
  async searchDeezer(query: string): Promise<DeezerResult[]> {
    return (await firstValueFrom(this.client.searchDeezer(query))).map(toDeezerResult);
  }

  /**
   * L'extrait d'un morceau du pool. Le pool ne garde pas l'adresse de l'extrait (elle est signée et
   * expire) : on la redemande à Deezer, en cherchant « artiste titre » et en reprenant **le résultat qui a le même
   * identifiant Deezer**. Jamais un autre : une autre version du titre ferait entendre un extrait que le jeu n'aura pas
   * (Deezer a retiré celui de ce morceau). `null` s'il n'y en a pas.
   */
  async findPreviewUrl(track: Pick<PoolTrack, 'artist' | 'title' | 'deezerTrackId'>): Promise<string | null> {
    const results = await this.searchDeezer(`${track.artist} ${track.title}`);
    return results.find(result => result.deezerTrackId === track.deezerTrackId)?.previewUrl ?? null;
  }

  /** Les autres versions du morceau chez Deezer qui ont un extrait : le même « artiste titre », sans le morceau lui-même. */
  async findReplacements(track: Pick<PoolTrack, 'artist' | 'title' | 'deezerTrackId'>): Promise<DeezerResult[]> {
    const results = await this.searchDeezer(`${track.artist} ${track.title}`);
    return results.filter(result => result.deezerTrackId !== track.deezerTrackId && result.previewUrl);
  }

  /** Reprend un morceau du pool depuis une autre version de Deezer (identifiant, noms, pochette, année, rang, extrait) ; thèmes et titres alternatifs sont gardés. */
  async replaceSource(id: number, deezerTrackId: number): Promise<void> {
    await firstValueFrom(this.client.updateTrack(id, { deezerTrackId }));
  }
}

function toCandidate(item: CandidateItem): Candidate {
  return {
    similar: item.similar ? { title: item.similar.title, inSas: item.similar.inSas } : null,
    id: item.id,
    deezerTrackId: item.deezerTrackId,
    priority: item.priority === 'A' || item.priority === 'B' || item.priority === 'C' ? (item.priority as CandidatePriority) : null,
    source: item.source === 'suggestion' || item.source === 'contributor' ? (item.source as CandidateSource) : 'manual',
    status: item.status === 'ready' || item.status === 'not_found' ? (item.status as CandidateStatus) : 'pending',
    artist: item.artist ?? null,
    title: item.title ?? null,
    releaseYear: item.releaseYear ?? null,
    rank: item.rank ?? null,
    preview: toPreviewState(item.previewStatus),
    inCatalogue: item.inCatalogue,
    isDismissed: item.isDismissed,
    isAdding: item.isAdding,
    proposalCount: item.proposalCount ?? 0,
    proposedBy: item.proposedBy ?? null,
    inVote: item.inVote ?? false,
    votes: { yes: item.votesYes ?? 0, no: item.votesNo ?? 0, unknown: item.votesUnknown ?? 0 },
    voters: { yes: item.voters?.yes ?? [], no: item.voters?.no ?? [], unknown: item.voters?.unknown ?? [] },
    voteResultReady: item.voteResultReady ?? false,
    artistFans: item.artistFans ?? null,
    playlistCount: item.playlistCount ?? null,
    artistFoundPercent: item.artistFoundPercent ?? null,
    artistAnswerCount: item.artistAnswerCount ?? 0,
    artistPoolTrackCount: item.artistPoolTrackCount ?? 0,
    youtubeVideoId: item.youtubeVideoId ?? null,
    youtubeState: toClipState(item.youtubeState),
    musicBrainz: item.musicBrainz
      ? {
          recordingId: item.musicBrainz.recordingId, year: item.musicBrainz.year ?? null, country: item.musicBrainz.country ?? null,
          isCover: item.musicBrainz.isCover, isLive: item.musicBrainz.isLive,
        }
      : null,
  };
}

function toClipState(state: string | undefined): ClipState | null {
  return state === 'found' || state === 'ambiguous' || state === 'missing' || state === 'cleared' ? state : null;
}

function toVideoDetail(item: CandidateVideoDetail | VideoPreview): VideoDetail {
  return {
    videoId: item.videoId,
    title: item.title,
    channel: item.channel,
    views: item.views ?? null,
    durationSeconds: item.durationSeconds ?? null,
    embeddable: item.embeddable,
    readAt: new Date(item.readAt),
    // L'aperçu d'un lien collé vient d'être lu : jamais périmé.
    stale: 'stale' in item ? item.stale : false,
  };
}

const VIDEO_REFUSALS: Readonly<Record<string, VideoRefusal>> = {
  'catalogue.youtube_invalid_link': 'invalidLink',
  'catalogue.youtube_video_not_found': 'notFound',
  'catalogue.youtube_unavailable': 'unavailable',
  'catalogue.youtube_quota_exceeded': 'quotaExceeded',
  'catalogue.youtube_not_configured': 'notConfigured',
};

/** Exécute l'appel : un refus attendu de YouTube devient une issue typée, toute autre erreur est relancée telle quelle. */
async function attempt<T>(call: () => Promise<T>): Promise<VideoOutcome<T>> {
  try {
    return { ok: true, value: await call() };
  } catch (error) {
    const refusal = VIDEO_REFUSALS[(await toAppError(error)).code];
    if (refusal === undefined) throw error;
    return { ok: false, refusal };
  }
}

function toContributor(item: ContributorResponse): Contributor {
  return {
    playerId: item.playerId, proposed: item.proposed, pending: item.pending, added: item.added, dismissed: item.dismissed,
    recent: item.recent.map(toProposal),
    voted: item.voted,
    votes: item.recentVotes.map(toGivenVote),
  };
}

function toGivenVote(item: VoteHistoryItem): GivenVote {
  const choice: VoteChoice = item.choice === 'yes' || item.choice === 'no' ? item.choice : 'unknown';
  const outcome: ProposalOutcome = item.outcome === 'added' || item.outcome === 'dismissed' ? item.outcome : 'pending';
  return {
    deezerTrackId: item.deezerTrackId, artist: item.artist, title: item.title, choice, votedAt: toInstant(item.votedAt) ?? '', outcome,
    decidedAt: toInstant(item.decidedAt),
  };
}

function toProposal(item: ProposalHistoryItem): Proposal {
  const outcome: ProposalOutcome = item.outcome === 'added' || item.outcome === 'dismissed' ? item.outcome : 'pending';
  return {
    deezerTrackId: item.deezerTrackId, artist: item.artist, title: item.title, proposedAt: toInstant(item.proposedAt) ?? '', outcome,
    decidedAt: toInstant(item.decidedAt),
  };
}

function toPoolTrack(item: TrackListItem): PoolTrack {
  return {
    id: item.id,
    deezerTrackId: item.deezerTrackId,
    artist: item.artist,
    title: item.title,
    releaseYear: item.releaseYear ?? null,
    preview: toPreviewState(item.previewStatus),
    previewMissingSince: toInstant(item.previewMissingSince),
    isDisabled: item.isDisabled,
    isUsed: item.isUsed,
    usages: item.usages.map(toModeUsage),
    genres: item.genres,
    themeIds: item.themeIds ?? [],
    altTitles: item.altTitles ?? [],
    feedback: item.feedback ? { more: item.feedback.more, less: item.feedback.less } : null,
    heard: item.heard ? { answers: item.heard.answers, found: item.heard.found, listenedSeconds: item.heard.listenedSeconds } : null,
    inCurrentChallenge: item.usages.some(usage => usage.inCurrentChallenge),
  };
}

function toRecheckResult(item: RecheckedTrack): PreviewRecheckResult {
  return {
    id: item.id,
    preview: toPreviewState(item.previewStatus),
    previewMissingSince: toInstant(item.previewMissingSince),
    answered: item.answered,
  };
}

function toModeUsage(usage: TrackModeUsage): ModeUsage {
  return {
    mode: usage.mode,
    unlockDate: toDay(usage.unlockDate),
    answerCount: usage.answerCount,
    foundCount: usage.foundCount,
  };
}

function toDeezerResult(result: DeezerTrackResult): DeezerResult {
  return {
    deezerTrackId: result.deezerTrackId,
    artist: result.artist,
    title: result.title,
    previewUrl: result.previewUrl ?? null,
  };
}

function toPreviewState(status: string): PreviewState {
  return status === 'available' || status === 'missing' ? status : 'unknown';
}

/** Une date telle que le client généré l'annonce (`Date`) et telle que le JSON la livre (texte ISO), ou absente. */
type ApiDate = Date | string | undefined | null;

/** Le client annonce un `Date`, le JSON livre un jour en texte (`2026-10-05`) : on garde le jour, sans fuseau. */
function toDay(value: ApiDate): string | null {
  if (value === undefined || value === null) return null;
  return (typeof value === 'string' ? value : value.toISOString()).slice(0, 10);
}

/** Le client annonce un `Date`, le JSON livre un instant en texte ISO : on garde le texte. */
function toInstant(value: ApiDate): string | null {
  if (value === undefined || value === null) return null;
  return typeof value === 'string' ? value : value.toISOString();
}

/** Le client annonce un `Date`, le JSON livre un instant en texte ISO : on rend un vrai `Date` (le domaine le compare et l'écrit en jour), ou `null` si la valeur est absente ou illisible : un `Invalid Date` ferait planter le rendu de l'écran. */
function toDate(value: ApiDate): Date | null {
  if (value === undefined || value === null) return null;
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? null : date;
}

function toFollowedPlaylist(p: FollowedPlaylistItem): FollowedPlaylist {
  return { playlistId: p.playlistId, title: p.title, trackCount: p.trackCount, lastReadAt: toDate(p.lastReadAt), lastAdded: p.lastAdded ?? null };
}

function toCheckedPlaylist(p: ApiCheckedPlaylist): CheckedPlaylist {
  return { playlistId: p.playlistId, title: p.title, trackCount: p.trackCount, alreadyFollowed: p.alreadyFollowed };
}

function toSources(r: SourcesResponse): Sources {
  return {
    enabled: r.enabled,
    perRun: r.perRun,
    maxPlaylists: r.maxPlaylists,
    candidatesWithoutFans: r.candidatesWithoutFans ?? 0,
    playlists: r.playlists.map(toFollowedPlaylist),
    youtube: {
      configured: r.youtube.configured, enabled: r.youtube.enabled, findClipsEnabled: r.youtube.findClipsEnabled,
      searchesToday: r.youtube.searchesToday, pendingCount: r.youtube.pendingCount,
    },
    musicBrainz: {
      enabled: r.musicBrainz.enabled, poolTotal: r.musicBrainz.poolTotal, poolChecked: r.musicBrainz.poolChecked,
      candidatesTotal: r.musicBrainz.candidatesTotal, candidatesChecked: r.musicBrainz.candidatesChecked,
      lastCheckedAt: r.musicBrainz.lastCheckedAt ?? null, lastCheckedCount: r.musicBrainz.lastCheckedCount,
      waiting: r.musicBrainz.waiting.map(t => ({ id: t.id, artist: t.artist, title: t.title, hasIsrc: t.hasIsrc })),
    },
    pool: { total: r.pool.total, bands: r.pool.bands.map(b => ({ from: b.from ?? null, to: b.to ?? null, count: b.count, percent: b.percent, targetPercent: b.targetPercent })) },
  };
}

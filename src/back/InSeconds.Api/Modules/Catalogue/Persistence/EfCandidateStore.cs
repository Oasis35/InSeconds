using InSeconds.Api.Infrastructure.Persistence;
using InSeconds.Api.Modules.Catalogue.Domain;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

public sealed class EfCandidateStore(InSecondsDbContext db, TimeProvider clock) : ICandidateStore
{
    public async ValueTask AddCandidateAsync(Candidate candidate, CancellationToken ct) => await db.AddAsync(candidate, ct);

    public void RemoveCandidate(Candidate candidate) => db.Remove(candidate);

    public Task<Candidate?> FindCandidateAsync(int id, CancellationToken ct) => db.Set<Candidate>().FirstOrDefaultAsync(c => c.Id == id, ct);

    public Task<Candidate?> FindByDeezerIdAsync(long deezerTrackId, CancellationToken ct) =>
        db.Set<Candidate>().AsNoTracking().FirstOrDefaultAsync(c => c.DeezerTrackId == deezerTrackId, ct);

    public async Task<IReadOnlySet<long>> DeezerIdsInSasAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        (await db.Set<Candidate>().AsNoTracking().Where(c => c.DismissedAt == null && deezerTrackIds.Contains(c.DeezerTrackId))
            .Select(c => c.DeezerTrackId).ToListAsync(ct)).ToHashSet();

    public async Task<IReadOnlyList<Candidate>> FindCandidatesAsync(IReadOnlyCollection<int> ids, CancellationToken ct) =>
        await db.Set<Candidate>().Where(c => ids.Contains(c.Id)).OrderBy(c => c.Id).ToListAsync(ct);

    public async Task<IReadOnlyList<int>> ListPendingCandidateIdsAsync(CancellationToken ct) =>
        await db.Set<Candidate>().AsNoTracking()
            .Where(c => c.Status == CandidateStatus.Pending && c.DismissedAt == null)
            .OrderBy(c => c.Id).Select(c => c.Id).ToListAsync(ct);

    public async Task<IReadOnlyList<int>> ListMissingFansCandidateIdsAsync(CancellationToken ct) =>
        await db.Set<Candidate>().AsNoTracking()
            .Where(c => c.Status == CandidateStatus.Ready && c.ArtistFans == null && c.DismissedAt == null)
            .OrderBy(c => c.Id).Select(c => c.Id).ToListAsync(ct);

    public async Task<IReadOnlyList<Candidate>> ListCandidatesToReadAsync(IReadOnlyCollection<int> ids, CancellationToken ct) =>
        await db.Set<Candidate>().AsNoTracking()
            .Where(c => ids.Contains(c.Id)
                && (c.Status == CandidateStatus.Pending || (c.Status == CandidateStatus.Ready && c.ArtistFans == null && c.DismissedAt == null)))
            .OrderBy(c => c.Id).ToListAsync(ct);

    // Une requête par candidat (ExecuteUpdate) : jamais la transaction d'un handler, la lecture de Deezer dure plusieurs secondes.
    public async Task SaveCandidateReadsAsync(IReadOnlyCollection<Candidate> candidates, CancellationToken ct)
    {
        foreach (var candidate in candidates)
        {
            var status = candidate.Status;
            var artist = candidate.Artist;
            var title = candidate.Title;
            var coverHash = candidate.CoverHash;
            var year = candidate.ReleaseYear;
            var rank = candidate.Rank;
            var preview = candidate.PreviewStatus;
            var albumId = candidate.AlbumId;
            var artistId = candidate.ArtistId;
            var duration = candidate.DurationSeconds;
            var artistFans = candidate.ArtistFans;
            var readAt = candidate.ReadAt;
            var isrc = candidate.Isrc;
            // Un autre code : sa fiche MusicBrainz est à redemander. À part, pour ne pas écraser une fiche écrite entre-temps.
            if (isrc is not null)
                await db.Set<Candidate>().Where(c => c.Id == candidate.Id && c.Isrc != null && c.Isrc != isrc).ExecuteUpdateAsync(s => s
                    .SetProperty(c => c.MusicBrainzRecordingId, (Guid?)null)
                    .SetProperty(c => c.MusicBrainzYear, (short?)null)
                    .SetProperty(c => c.MusicBrainzCountry, (string?)null)
                    .SetProperty(c => c.MusicBrainzIsCover, false)
                    .SetProperty(c => c.MusicBrainzIsLive, false)
                    .SetProperty(c => c.MusicBrainzCheckedAt, (DateTimeOffset?)null), ct);
            await db.Set<Candidate>().Where(c => c.Id == candidate.Id).ExecuteUpdateAsync(s => s
                .SetProperty(c => c.Status, status)
                .SetProperty(c => c.Artist, artist)
                .SetProperty(c => c.Title, title)
                .SetProperty(c => c.CoverHash, coverHash)
                .SetProperty(c => c.ReleaseYear, year)
                .SetProperty(c => c.Rank, rank)
                .SetProperty(c => c.PreviewStatus, preview)
                .SetProperty(c => c.AlbumId, albumId)
                .SetProperty(c => c.ArtistId, artistId)
                .SetProperty(c => c.DurationSeconds, duration)
                .SetProperty(c => c.ArtistFans, artistFans)
                .SetProperty(c => c.ReadAt, readAt)
                .SetProperty(c => c.Isrc, isrc), ct);
        }
    }

    // Une requête par candidat, sur les deux colonnes seulement : un candidat écarté, ajouté ou supprimé pendant la lecture n'est jamais écrasé.
    public async Task<IReadOnlyList<Candidate>> ListCandidatesForMusicBrainzAsync(
        IReadOnlyCollection<int> ids, DateTimeOffset checkedBefore, CancellationToken ct) =>
        await DueForMusicBrainz(checkedBefore).Where(c => ids.Contains(c.Id)).OrderBy(c => c.Id).ToListAsync(ct);

    public async Task<IReadOnlyList<int>> ListMusicBrainzCandidateIdsAsync(DateTimeOffset checkedBefore, int limit, CancellationToken ct) =>
        await DueForMusicBrainz(checkedBefore)
            .OrderBy(c => c.MusicBrainzCheckedAt != null).ThenBy(c => c.MusicBrainzCheckedAt).ThenBy(c => c.Id)
            .Take(limit).Select(c => c.Id).ToListAsync(ct);

    private IQueryable<Candidate> DueForMusicBrainz(DateTimeOffset checkedBefore) =>
        db.Set<Candidate>().AsNoTracking().Where(c => c.Status == CandidateStatus.Ready && c.DismissedAt == null
            && (c.MusicBrainzCheckedAt == null || c.MusicBrainzCheckedAt <= checkedBefore));

    public async Task SaveCandidateMusicBrainzAsync(Candidate candidate, CancellationToken ct)
    {
        var (isrc, recordingId, year) = (candidate.Isrc, candidate.MusicBrainzRecordingId, candidate.MusicBrainzYear);
        var (country, cover, live, checkedAt) = (candidate.MusicBrainzCountry, candidate.MusicBrainzIsCover, candidate.MusicBrainzIsLive, candidate.MusicBrainzCheckedAt);
        await db.Set<Candidate>().Where(c => c.Id == candidate.Id).ExecuteUpdateAsync(s => s
            .SetProperty(c => c.Isrc, isrc)
            .SetProperty(c => c.MusicBrainzRecordingId, recordingId)
            .SetProperty(c => c.MusicBrainzYear, year)
            .SetProperty(c => c.MusicBrainzCountry, country)
            .SetProperty(c => c.MusicBrainzIsCover, cover)
            .SetProperty(c => c.MusicBrainzIsLive, live)
            .SetProperty(c => c.MusicBrainzCheckedAt, checkedAt), ct);
    }

    public async Task SaveArtistFansAsync(IReadOnlyCollection<Candidate> candidates, CancellationToken ct)
    {
        foreach (var candidate in candidates)
        {
            var artistId = candidate.ArtistId;
            var artistFans = candidate.ArtistFans;
            await db.Set<Candidate>().Where(c => c.Id == candidate.Id).ExecuteUpdateAsync(s => s
                .SetProperty(c => c.ArtistId, artistId)
                .SetProperty(c => c.ArtistFans, artistFans), ct);
        }
    }

    public async Task<IReadOnlyDictionary<long, int>> FindKnownArtistFansAsync(IReadOnlyCollection<long> artistIds, CancellationToken ct)
    {
        if (artistIds.Count == 0)
            return new Dictionary<long, int>();
        var rows = await db.Set<Candidate>().AsNoTracking()
            .Where(c => c.ArtistId != null && c.ArtistFans != null && artistIds.Contains(c.ArtistId.Value))
            .Select(c => new { ArtistId = c.ArtistId!.Value, Fans = c.ArtistFans!.Value }).ToListAsync(ct);
        return rows.GroupBy(r => r.ArtistId).ToDictionary(g => g.Key, g => g.Max(r => r.Fans));
    }

    public async Task<IReadOnlySet<long>> DeezerIdsKnownAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct) =>
        (await db.Set<Candidate>().AsNoTracking().Where(c => deezerTrackIds.Contains(c.DeezerTrackId)).Select(c => c.DeezerTrackId).ToListAsync(ct)).ToHashSet();

    public Task<int> CountToTreatAsync(CancellationToken ct) =>
        db.Set<Candidate>().CountAsync(c => c.DismissedAt == null && c.Status != CandidateStatus.NotFound, ct);

    public async Task<IReadOnlyList<TrackName>> ListReadNamesAsync(CancellationToken ct) =>
        await db.Set<Candidate>().AsNoTracking().Where(c => c.Status == CandidateStatus.Ready && c.Artist != null && c.Title != null)
            .Select(c => new TrackName(c.Artist!, c.Title!)).ToListAsync(ct);

    public async Task AddSuggestionsAsync(IReadOnlyCollection<Candidate> candidates, CancellationToken ct)
    {
        await db.AddRangeAsync(candidates, ct);
        await db.SaveChangesAsync(ct);
    }

    // Lus, ni écartés ni en cours d'ajout (même règle que Candidate.IsAddingAt), sans identifiant ni état ; puis les Missing à retenter.
    private IQueryable<Candidate> ClipTargets(DateTimeOffset now)
    {
        var addCutoff = now - Candidate.AddRequestTimeout;
        var retryBefore = now - Candidate.ClipRetryDelay;
        return db.Set<Candidate>().AsNoTracking().Where(c =>
            c.Status == CandidateStatus.Ready && c.DismissedAt == null && c.Artist != null && c.Title != null
            && (c.AddRequestedAt == null || c.AddRequestedAt <= addCutoff)
            && c.YoutubeVideoId == null
            && (c.YoutubeState == null
                || (c.YoutubeState == ClipState.Missing && c.YoutubeSearchAttempts < Candidate.ClipMaxAttempts && c.YoutubeCheckedAt <= retryBefore)));
    }

    private static ClipTarget ToTarget(Candidate c) => new(c.Id, c.Artist!, c.Title!, c.DurationSeconds);

    public async Task<IReadOnlyList<ClipTarget>> ListClipTargetsAsync(int limit, DateTimeOffset now, CancellationToken ct) =>
        (await ClipTargets(now).OrderBy(c => c.YoutubeState == null ? 0 : 1).ThenByDescending(c => c.Rank != null).ThenByDescending(c => c.Rank).ThenBy(c => c.Id)
            .Take(limit).ToListAsync(ct))
        .Select(ToTarget).ToList();

    // Même règle que la liste : un candidat écarté, parti au pool ou plus lu entre le message et son traitement ne coûte aucune recherche.
    public async Task<IReadOnlyList<ClipTarget>> FindClipTargetsAsync(IReadOnlyCollection<int> candidateIds, CancellationToken ct) =>
        (await ClipTargets(clock.GetUtcNow()).Where(c => candidateIds.Contains(c.Id) && c.YoutubeState == null)
            .OrderBy(c => c.Id).ToListAsync(ct)).Select(ToTarget).ToList();

    // La règle est celle du domaine (Candidate.RecordClipSearch) ; une requête par candidat, avec la garde de la base : jamais sur un identifiant
    // déjà posé (l'admin a pu en poser un pendant la recherche), un candidat supprimé est ignoré.
    public async Task SaveClipResultsAsync(IReadOnlyCollection<ClipResult> results, DateTimeOffset now, CancellationToken ct)
    {
        var ids = results.Select(r => r.CandidateId).ToList();
        var loaded = await db.Set<Candidate>().AsNoTracking().Where(c => ids.Contains(c.Id)).ToDictionaryAsync(c => c.Id, ct);
        foreach (var result in results)
        {
            if (!loaded.TryGetValue(result.CandidateId, out var candidate))
                continue;

            candidate.RecordClipSearch(result.State, result.VideoId, now);
            var id = candidate.Id;
            var state = candidate.YoutubeState;
            var videoId = candidate.YoutubeVideoId;
            var checkedAt = candidate.YoutubeCheckedAt;
            var attempts = candidate.YoutubeSearchAttempts;
            await db.Set<Candidate>()
                .Where(c => c.Id == id && c.YoutubeVideoId == null && (c.YoutubeState == null || c.YoutubeState == ClipState.Missing))
                .ExecuteUpdateAsync(s => s
                    .SetProperty(c => c.YoutubeVideoId, videoId)
                    .SetProperty(c => c.YoutubeState, state)
                    .SetProperty(c => c.YoutubeCheckedAt, checkedAt)
                    .SetProperty(c => c.YoutubeSearchAttempts, attempts), ct);
        }
    }

    public async Task<IReadOnlyList<ClipCheck>> ListClipsToCheckAsync(DateTimeOffset olderThan, CancellationToken ct) =>
        (await db.Set<Candidate>().AsNoTracking()
            .Where(c => c.YoutubeVideoId != null && (c.YoutubeCheckedAt == null || c.YoutubeCheckedAt <= olderThan))
            .OrderBy(c => c.Id).Select(c => new { c.Id, VideoId = c.YoutubeVideoId! }).ToListAsync(ct))
        .Select(c => new ClipCheck(c.Id, c.VideoId)).ToList();

    public async Task<IReadOnlyList<ClipCheck>> ListCandidateClipsAsync(CancellationToken ct) =>
        (await db.Set<Candidate>().AsNoTracking()
            .Where(c => c.YoutubeVideoId != null)
            .OrderBy(c => c.Id).Select(c => new { c.Id, VideoId = c.YoutubeVideoId! }).ToListAsync(ct))
        .Select(c => new ClipCheck(c.Id, c.VideoId)).ToList();

    // Une requête par clip, sur le couple (candidat, identifiant lu) : si l'admin a posé une autre vidéo pendant l'appel à YouTube, rien n'est touché.
    public async Task MarkClipsCheckedAsync(IReadOnlyCollection<ClipCheck> clips, DateTimeOffset now, CancellationToken ct)
    {
        foreach (var (id, videoId) in clips)
        {
            await db.Set<Candidate>().Where(c => c.Id == id && c.YoutubeVideoId == videoId)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.YoutubeCheckedAt, (DateTimeOffset?)now), ct);
        }
    }

    public async Task ClearGoneClipsAsync(IReadOnlyCollection<ClipCheck> clips, CancellationToken ct)
    {
        foreach (var (id, videoId) in clips)
        {
            await db.Set<Candidate>().Where(c => c.Id == id && c.YoutubeVideoId == videoId)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(c => c.YoutubeVideoId, (string?)null)
                    .SetProperty(c => c.YoutubeState, (ClipState?)null), ct);
        }
    }

    public Task<int> CountClipTargetsAsync(CancellationToken ct) => ClipTargets(clock.GetUtcNow()).CountAsync(ct);
}

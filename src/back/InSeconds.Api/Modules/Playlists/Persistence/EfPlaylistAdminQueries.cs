using InSeconds.Api.Modules.Playlists.Domain;
using InSeconds.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace InSeconds.Api.Modules.Playlists.Persistence;

public sealed class EfPlaylistAdminQueries(InSecondsDbContext db) : IPlaylistAdminQueries
{
    public async Task<IReadOnlyList<AdminPlaylistRow>> ListAsync(int max, CancellationToken ct)
    {
        var rows = await RowsAsync(null, ct);
        return [.. rows.OrderByDescending(r => r.LastActivityAt).Take(max)];
    }

    public async Task<IReadOnlyDictionary<long, IReadOnlyList<AdminPlaylistRef>>> UsedByAsync(IReadOnlyCollection<long> originals, CancellationToken ct)
    {
        long[] ids = [.. originals.Distinct()];
        if (ids.Length == 0)
            return new Dictionary<long, IReadOnlyList<AdminPlaylistRef>>();
        long?[] nullable = [.. ids.Cast<long?>()];

        var drawn = await (from t in db.Set<ChallengeTrack>().AsNoTracking()
                           where nullable.Contains(t.SubstitutedFromTrackId)
                           join c in db.Set<Challenge>().AsNoTracking() on t.ChallengeId equals c.Id
                           select new { Original = t.SubstitutedFromTrackId!.Value, ChallengeId = c.Id, c.CreatorId, c.PlaylistId }).Distinct().ToListAsync(ct);
        var pooled = await db.Set<PoolAddition>().AsNoTracking().Where(a => ids.Contains(a.DeezerTrackId) && a.PreviewState == PreviewState.Silent)
            .Select(a => new { Original = a.DeezerTrackId, a.CreatorId, a.PlaylistId }).Distinct().ToListAsync(ct);
        var playlistIds = drawn.Select(d => d.PlaylistId).Concat(pooled.Select(p => p.PlaylistId)).Distinct().ToArray();
        if (playlistIds.Length == 0)
            return new Dictionary<long, IReadOnlyList<AdminPlaylistRef>>();

        // Le défi le plus récent de chaque (créateur, playlist) : l'identifiant de sa fiche et son titre, comme la liste de l'écran Playlists. La fiche (et son filtre) ne lit que ce défi :
        // un titre remplacé dans un défi plus ancien seulement ne donne pas de puce, pour qu'une puce mène toujours à une revue qui contient le titre.
        var latest = (await db.Set<Challenge>().AsNoTracking().Where(c => playlistIds.Contains(c.PlaylistId))
                .Select(c => new { c.Id, c.CreatorId, c.PlaylistId, c.PlaylistTitle, c.CreatedAt }).ToListAsync(ct))
            .GroupBy(c => (c.CreatorId, c.PlaylistId)).ToDictionary(g => g.Key, g => g.MaxBy(c => c.CreatedAt)!);
        var uses = drawn.Where(d => latest.TryGetValue((d.CreatorId, d.PlaylistId), out var last) && last.Id == d.ChallengeId).Select(d => (d.Original, d.CreatorId, d.PlaylistId))
            .Concat(pooled.Where(p => latest.ContainsKey((p.CreatorId, p.PlaylistId))).Select(p => (p.Original, p.CreatorId, p.PlaylistId)))
            .Distinct().ToList();
        return uses.GroupBy(u => u.Original).ToDictionary(
            g => g.Key,
            g => (IReadOnlyList<AdminPlaylistRef>)[.. g.Select(u => latest[(u.CreatorId, u.PlaylistId)]).DistinctBy(c => c.Id).OrderBy(c => c.PlaylistTitle).ThenBy(c => c.Id).Select(c => new AdminPlaylistRef(c.Id, c.PlaylistTitle))]);
    }

    public async Task<long?> PlaylistIdOfAsync(int challengeId, CancellationToken ct) =>
        await db.Set<Challenge>().AsNoTracking().Where(c => c.Id == challengeId).Select(c => (long?)c.PlaylistId).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<RefreshRunRow>> ListRunsAsync(long playlistId, int max, CancellationToken ct) =>
        await db.Set<RefreshRun>().AsNoTracking().Where(r => r.PlaylistId == playlistId).OrderByDescending(r => r.At).ThenByDescending(r => r.Id).Take(max)
            .Select(r => new RefreshRunRow(
                r.Id, r.Scope, r.At, r.Forced, r.Gone, r.AnnouncedBefore, r.AnnouncedAfter, r.PlayableBefore, r.PlayableAfter, r.SilentBefore, r.SilentAfter, r.Changes.Count))
            .ToListAsync(ct);

    public async Task<(RefreshRunRow Run, IReadOnlyList<RefreshChangeEntry> Changes)?> FindRunAsync(long playlistId, long runId, CancellationToken ct)
    {
        var run = await db.Set<RefreshRun>().AsNoTracking().Where(r => r.Id == runId && r.PlaylistId == playlistId)
            .Select(r => new RefreshRunRow(
                r.Id, r.Scope, r.At, r.Forced, r.Gone, r.AnnouncedBefore, r.AnnouncedAfter, r.PlayableBefore, r.PlayableAfter, r.SilentBefore, r.SilentAfter, r.Changes.Count))
            .FirstOrDefaultAsync(ct);
        if (run is null)
            return null;
        var changes = await db.Set<RefreshChange>().AsNoTracking().Where(c => c.RunId == runId).OrderBy(c => c.Kind).ThenBy(c => c.Artist).ThenBy(c => c.Title)
            .Select(c => new RefreshChangeEntry(c.DeezerTrackId, c.Artist, c.Title, c.Kind)).ToListAsync(ct);
        return (run, changes);
    }

    public async Task<AdminPlaylistDetail?> FindAsync(int challengeId, CancellationToken ct)
    {
        var key = await db.Set<Challenge>().AsNoTracking().Where(c => c.Id == challengeId).Select(c => new { c.CreatorId, c.PlaylistId }).FirstOrDefaultAsync(ct);
        if (key is null)
            return null;
        var row = (await RowsAsync(key.PlaylistId, ct)).Single(r => r.CreatorId == key.CreatorId);
        var tracks = await db.Set<ChallengeTrack>().AsNoTracking().Where(t => t.ChallengeId == row.ChallengeId).OrderBy(t => t.Position)
            .Select(t => new AdminChallengeTrack(t.Position, t.DeezerTrackId, t.Artist, t.Title, t.Substitution, t.SubstitutedFromTrackId, t.SilentNotedAt))
            .ToListAsync(ct);
        var pool = await db.Set<PoolAddition>().AsNoTracking().Where(a => a.CreatorId == key.CreatorId && a.PlaylistId == key.PlaylistId)
            .OrderBy(a => a.AddedAt).ThenBy(a => a.DeezerTrackId)
            .Select(a => new AdminPoolTrack(a.DeezerTrackId, a.Artist, a.Title, a.PreviewState, a.AddedAt, a.PreviewCheckedAt, a.SourceKey))
            .ToListAsync(ct);
        return new AdminPlaylistDetail(row, tracks, pool);
    }

    public async Task<IReadOnlyDictionary<(Guid CreatorId, long PlaylistId), AdminPoolSnapshot>> ListPoolsAsync(CancellationToken ct)
    {
        var rows = await db.Set<PoolAddition>().AsNoTracking()
            .Select(a => new { a.CreatorId, a.PlaylistId, a.DeezerTrackId, a.PreviewState, a.PreviewCheckedAt })
            .ToListAsync(ct);
        return rows.GroupBy(r => (r.CreatorId, r.PlaylistId)).ToDictionary(
            g => g.Key,
            g => new AdminPoolSnapshot(
                new PoolMembers([.. g.Where(r => r.PreviewState != PreviewState.Silent).Select(r => r.DeezerTrackId)], [.. g.Where(r => r.PreviewState == PreviewState.Silent).Select(r => r.DeezerTrackId)]),
                g.Max(r => r.PreviewCheckedAt)));
    }

    // Les défis, regroupés par créateur et playlist ; restreint à une playlist pour la fiche.
    private async Task<List<AdminPlaylistRow>> RowsAsync(long? playlistId, CancellationToken ct)
    {
        var challenges = await db.Set<Challenge>().AsNoTracking().Where(c => playlistId == null || c.PlaylistId == playlistId)
            .Select(c => new { c.Id, c.CreatorId, c.PlaylistId, c.PlaylistTitle, c.HandMade, c.OriginReference, c.CreatedAt, c.LastPlayedAt, c.PlayableTracks, c.AnnouncedTracks })
            .ToListAsync(ct);
        var ids = challenges.Select(c => c.Id).ToList();
        var sessions = (await db.Set<PlaySession>().AsNoTracking().Where(s => ids.Contains(s.ChallengeId))
                .GroupBy(s => s.ChallengeId)
                .Select(g => new { ChallengeId = g.Key, Started = g.Count(), Finished = g.Count(s => s.Status == PlayStatus.Completed), Abandoned = g.Count(s => s.Status == PlayStatus.Abandoned) })
                .ToListAsync(ct))
            .ToDictionary(s => s.ChallengeId);
        var latestIds = challenges.GroupBy(c => (c.CreatorId, c.PlaylistId)).Select(g => g.MaxBy(c => c.CreatedAt)!.Id).ToList();
        var tracks = (await db.Set<ChallengeTrack>().AsNoTracking().Where(t => latestIds.Contains(t.ChallengeId))
                .GroupBy(t => t.ChallengeId)
                .Select(g => new { ChallengeId = g.Key, Replaced = g.Count(t => t.Substitution != null), Silent = g.Count(t => t.SilentNotedAt != null) })
                .ToListAsync(ct))
            .ToDictionary(t => t.ChallengeId);

        return [.. challenges.GroupBy(c => (c.CreatorId, c.PlaylistId)).Select(g =>
        {
            var latest = g.MaxBy(c => c.CreatedAt)!;
            var counts = g.Select(c => sessions.GetValueOrDefault(c.Id)).Where(s => s is not null).ToList();
            var lastTracks = tracks.GetValueOrDefault(latest.Id);
            return new AdminPlaylistRow(
                latest.Id, latest.CreatorId, latest.PlaylistId, latest.PlaylistTitle, latest.HandMade ? "hand" : latest.OriginReference is not null ? "spotify" : "deezer",
                g.Min(c => c.CreatedAt), g.Max(c => c.LastPlayedAt), g.Max(c => c.LastPlayedAt ?? c.CreatedAt), g.Count(), counts.Sum(s => s!.Started), counts.Sum(s => s!.Finished), counts.Sum(s => s!.Abandoned),
                latest.PlayableTracks, latest.AnnouncedTracks, lastTracks?.Replaced ?? 0, lastTracks?.Silent ?? 0);
        })];
    }
}

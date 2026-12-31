using System.Collections.Concurrent;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Api.Modules.Catalogue.Domain;
using InSeconds.Deezer;
using InSeconds.MusicBrainz;
using Microsoft.Extensions.Options;
using Wolverine;
using Wolverine.Attributes;

namespace InSeconds.Api.Modules.Catalogue.Application;

// L'année des morceaux hors pool, en deux temps : Deezer d'abord (quelques appels, l'année de secours est là tout de suite), puis MusicBrainz, une requête
// toutes les 2 s. Deux files : la première étape d'un défi neuf n'attend pas les secondes de MusicBrainz des précédents.

/// <summary>Les morceaux mis en file il y a peu : un lien très joué ne remet pas la même recherche à chaque partie. En mémoire, un redémarrage l'oublie.</summary>
public sealed class ReleaseYearRequests(TimeProvider time)
{
    public static readonly TimeSpan Quiet = TimeSpan.FromMinutes(10);

    private readonly ConcurrentDictionary<long, DateTimeOffset> _queued = new();

    public bool Recently(long deezerTrackId) => _queued.TryGetValue(deezerTrackId, out var at) && time.GetUtcNow() - at < Quiet;

    public void Note(IEnumerable<long> deezerTrackIds)
    {
        foreach (var id in deezerTrackIds)
            _queued[id] = time.GetUtcNow();
    }
}

public sealed class TrackReleaseYears(IReleaseYearStore store, IMessageBus bus, ReleaseYearRequests requests, TimeProvider time) : ITrackReleaseYears
{
    public async Task<IReadOnlyDictionary<long, int>> PeekAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct)
    {
        var ids = deezerTrackIds.Distinct().ToList();
        if (ids.Count == 0)
            return new Dictionary<long, int>();

        var cached = await store.FindAsync(ids, ct);
        var pool = await store.FindInPoolAsync(ids, ct);
        return cached.SelectMany(c => new[] { (c.DeezerTrackId, Year: c.DeezerYear), (c.DeezerTrackId, Year: c.MusicBrainzYear) })
            .Concat(pool.Select(p => (p.DeezerTrackId, p.Year)))
            .Where(y => y.Year is { } year && year <= time.GetUtcNow().Year)
            .GroupBy(y => y.DeezerTrackId, y => (int)y.Year!.Value)
            .ToDictionary(g => g.Key, g => g.Min());
    }

    public async Task QueueAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct)
    {
        var ids = deezerTrackIds.Distinct().Where(id => !requests.Recently(id)).ToList();
        if (ids.Count == 0)
            return;

        // Un morceau du pool déjà vérifié par MusicBrainz a sa bonne année.
        var verified = (await store.FindInPoolAsync(ids, ct)).Where(p => p.Verified).Select(p => p.DeezerTrackId).ToHashSet();
        var cached = (await store.FindAsync(ids, ct)).ToDictionary(c => c.DeezerTrackId);

        var unknown = ids.Where(id => !verified.Contains(id) && !cached.ContainsKey(id)).ToList();
        if (unknown.Count > 0)
            await bus.SendAsync(new ResolveDeezerYears(unknown));

        var unchecked_ = ids.Where(id => !verified.Contains(id) && cached.TryGetValue(id, out var year) && year.NeedsMusicBrainz).ToList();
        if (unchecked_.Count > 0)
            await bus.SendAsync(new ResolveMusicBrainzYears(unchecked_));

        requests.Note(unknown.Concat(unchecked_));
    }
}

/// <summary>Lire chez Deezer l'année et le code de ces morceaux.</summary>
public sealed record ResolveDeezerYears(IReadOnlyList<long> DeezerTrackIds);

public static class ResolveDeezerYearsHandler
{
    // Un morceau sans réponse n'est pas noté : il sera redemandé à la prochaine partie (piège 16).
    [NonTransactional]
    public static async Task<ResolveMusicBrainzYears?> Handle(
        ResolveDeezerYears message, IReleaseYearStore store, ITrackMetadataSource deezer, TimeProvider time, CancellationToken ct)
    {
        var known = (await store.FindAsync(message.DeezerTrackIds, ct)).Select(y => y.DeezerTrackId).ToHashSet();
        var withCode = new List<long>();
        foreach (var id in message.DeezerTrackIds.Where(id => !known.Contains(id)))
        {
            var lookup = await deezer.GetTrackAsync(id, ct);
            if (lookup is TrackMetadataLookup.Unavailable)
                continue;

            var track = (lookup as TrackMetadataLookup.Found)?.Track;
            var year = TrackReleaseYear.Create(id, track?.Isrc, track?.ReleaseYear, time.GetUtcNow());
            await store.AddAsync(year, ct);
            if (year.NeedsMusicBrainz)
                withCode.Add(id);
        }

        return withCode.Count > 0 ? new ResolveMusicBrainzYears(withCode) : null;
    }
}

/// <summary>Demander à MusicBrainz l'année de première sortie de ces morceaux.</summary>
public sealed record ResolveMusicBrainzYears(IReadOnlyList<long> DeezerTrackIds);

public static class ResolveMusicBrainzYearsHandler
{
    // Jusqu'à 20 morceaux d'un défi, à 2 s chacun au mieux et sans découpage : plus que les 60 s par défaut.
    [MessageTimeout(180)]
    [NonTransactional]
    public static async Task Handle(
        ResolveMusicBrainzYears message, IReleaseYearStore store, IRecordingLookup musicBrainz, IOptionsMonitor<MusicBrainzOptions> options,
        TimeProvider time, CancellationToken ct)
    {
        if (!options.CurrentValue.Enabled)
            return;

        foreach (var year in (await store.FindAsync(message.DeezerTrackIds, ct)).Where(y => y.NeedsMusicBrainz))
        {
            var lookup = await musicBrainz.LookupAsync(year.Isrc!, ct);
            // MusicBrainz en panne : inutile d'attendre le délai de chacun, la prochaine mise en file redemande.
            if (lookup is RecordingLookup.Unavailable)
                break;

            year.RecordMusicBrainz((lookup as RecordingLookup.Found)?.Year, time.GetUtcNow());
            await store.SaveMusicBrainzAsync(year, ct);
        }
    }
}

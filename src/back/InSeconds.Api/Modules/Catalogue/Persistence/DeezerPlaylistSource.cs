using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>
/// Lit une playlist Deezer pour un mode : le lien court se résout chez Deezer (<see cref="IShortLinkResolver"/>), le reste se lit par
/// <see cref="PlaylistInput"/>, puis le titre et les morceaux par <see cref="ITrackListSource"/>. Rien n'est écrit en base ni gardé : les adresses d'extrait sont
/// signées pour 15 min, chaque demande en redemande de fraîches (piège 14), au plus <see cref="DeezerTrackPreviews.MaxParallelLookups"/> à la fois (piège 16).
/// </summary>
public sealed class DeezerPlaylistSource(
    ITrackListSource lists,
    IShortLinkResolver shortLinks,
    IPreviewProvider previews,
    IOptionsMonitor<CatalogueOptions> options) : IPlaylistSource
{
    /// <summary>Le plafond de lecture : une playlist plus longue est lue jusqu'à là, dans l'ordre de Deezer.</summary>
    internal const int MaxTracksCap = 500;

    public async Task<PlaylistReading> ReadAsync(string input, int maxTracks, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(input);

        var resolved = await ResolveIdAsync(input, ct);
        if (resolved.Reading is { } early)
            return early;
        var playlistId = resolved.PlaylistId;

        switch (await lists.GetPlaylistInfoAsync(playlistId, ct))
        {
            case PlaylistInfoLookup.NotFound:
                return new PlaylistReading.NotFound();
            case PlaylistInfoLookup.Found info:
                var limit = Math.Clamp(maxTracks, 1, MaxTracksCap);
                return await lists.GetPlaylistTracksAsync(playlistId, limit, ct) switch
                {
                    TrackListLookup.NotFound => new PlaylistReading.NotFound(),
                    TrackListLookup.Found found => new PlaylistReading.Found(ToContent(info.Playlist, found.Tracks)),
                    _ => new PlaylistReading.Unavailable(),
                };
            default:
                return new PlaylistReading.Unavailable();
        }
    }

    public async Task<IReadOnlyDictionary<long, string>> GetPreviewUrlsAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct)
    {
        ArgumentNullException.ThrowIfNull(deezerTrackIds);
        using var gate = new SemaphoreSlim(DeezerTrackPreviews.MaxParallelLookups);
        var lookups = await Task.WhenAll(deezerTrackIds.Distinct().Select(async id =>
        {
            await gate.WaitAsync(ct);
            try
            {
                return (Id: id, Lookup: await previews.GetPreviewAsync(id, ct));
            }
            finally
            {
                gate.Release();
            }
        }));
        return lookups
            .Where(l => l.Lookup is PreviewLookup.Found)
            .ToDictionary(l => l.Id, l => ((PreviewLookup.Found)l.Lookup).Url);
    }

    private async Task<(long PlaylistId, PlaylistReading? Reading)> ResolveIdAsync(string input, CancellationToken ct)
    {
        if (ShortLinkResolver.TryParseShortLink(input, out _))
        {
            return await shortLinks.ResolvePlaylistAsync(input, ct) switch
            {
                ShortLinkLookup.Found found => (found.PlaylistId, null),
                ShortLinkLookup.Unavailable => (0, new PlaylistReading.Unavailable()),
                _ => (0, new PlaylistReading.NotAPlaylist()),
            };
        }

        return PlaylistInput.TryParse(input, out var id) ? (id, null) : (0, new PlaylistReading.NotAPlaylist());
    }

    private PlaylistContent ToContent(DeezerPlaylistInfo info, IReadOnlyList<DeezerTrack> tracks)
    {
        var catalogue = options.CurrentValue;
        var playable = tracks
            .Where(t => !string.IsNullOrEmpty(t.PreviewUrl))
            .DistinctBy(t => t.DeezerTrackId)
            .Select(t => new PlaylistTrack(t.DeezerTrackId, t.Artist, t.Title, TrackTitles.CleanDisplayTitle(t.Title), catalogue.CoverUrl(t.CoverHash)))
            .ToList();
        return new PlaylistContent(info.PlaylistId, info.Title, info.TrackCount, playable);
    }
}

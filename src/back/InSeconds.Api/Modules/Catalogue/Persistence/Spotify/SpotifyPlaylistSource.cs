using InSeconds.Api.Modules.Catalogue.Application;
using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;
using Microsoft.Extensions.Options;

namespace InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

/// <summary>
/// Lit une playlist Spotify publique (<see cref="ISpotifyPlaylists"/>) et en bâtit une playlist **Deezer** : chaque morceau est cherché chez Deezer
/// (<see cref="SpotifyMatching"/>), seuls ceux qui y existent avec un extrait sont jouables. Spotify ne sert qu'à lister des noms : le son et les pochettes restent ceux de
/// Deezer (piège 47). Les recherches sont espacées par lots (<see cref="RefreshOptions"/> : le quota de Deezer est partagé, ~50 requêtes / 5 s) et gardées par
/// <see cref="CachedTrackSearch"/> : un nouveau tirage ne les refait pas. Un morceau sur lequel Deezer n'a pas répondu n'est pas « perdu » : si la panne touche trop de
/// recherches, toute la lecture est <see cref="PlaylistReading.Unavailable"/> plutôt qu'une playlist amputée à tort (piège 16).
/// </summary>
public sealed class SpotifyPlaylistSource(
    ISpotifyPlaylists spotify, CachedTrackSearch search, IOptionsMonitor<CatalogueOptions> catalogue, IOptionsMonitor<RefreshOptions> refresh, TimeProvider time)
{
    /// <summary>Au-delà de cette part de recherches sans réponse de Deezer, la conversion n'est pas fiable : on réessaiera plus tard.</summary>
    private const double MaxUnavailableShare = 0.2;

    private const int ResultsPerSearch = 5;

    /// <summary>
    /// Conversions menées en même temps dans le processus : une conversion de 100 morceaux dure ~14 s et occupe le quota Deezer, qui est partagé. Les suivantes attendent
    /// leur tour (l'attente suit l'annulation de la requête) plutôt que d'épuiser le quota et de faire échouer toutes les conversions.
    /// </summary>
    public const int MaxConcurrentConversions = 2;

    private static readonly SemaphoreSlim ConversionGate = new(MaxConcurrentConversions, MaxConcurrentConversions);

    public async Task<PlaylistReading> ReadAsync(string spotifyId, int maxTracks, CancellationToken ct)
    {
        switch (await spotify.ReadAsync(spotifyId, ct))
        {
            case SpotifyLookup.NotFound:
                return new PlaylistReading.NotFound();
            case SpotifyLookup.Found found:
                return await ConvertAsync(found.Playlist, Math.Min(maxTracks, SpotifyEmbedClient.EmbedLimit), ct);
            case SpotifyLookup.Unavailable:
                return new PlaylistReading.SpotifyUnavailable();
            default:
                throw new InvalidOperationException("Résultat de lecture Spotify inconnu.");
        }
    }

    private async Task<PlaylistReading> ConvertAsync(SpotifyPlaylist playlist, int maxTracks, CancellationToken ct)
    {
        await ConversionGate.WaitAsync(ct);
        try
        {
            return await ConvertGatedAsync(playlist, maxTracks, ct);
        }
        finally
        {
            ConversionGate.Release();
        }
    }

    private async Task<PlaylistReading> ConvertGatedAsync(SpotifyPlaylist playlist, int maxTracks, CancellationToken ct)
    {
        var wanted = playlist.Tracks.Take(maxTracks).ToList();
        var settings = refresh.CurrentValue;
        var batchSize = Math.Max(1, settings.BatchSize);
        var matched = new List<DeezerTrack?>();
        var lost = new List<LostTrack>();
        var unavailable = 0;
        for (var start = 0; start < wanted.Count; start += batchSize)
        {
            if (start > 0 && settings.BatchDelay > TimeSpan.Zero)
                await Task.Delay(settings.BatchDelay, time, ct);

            var group = wanted.Skip(start).Take(batchSize).ToList();
            var batch = await Task.WhenAll(group.Select(track => SearchOneAsync(track, ct)));
            for (var i = 0; i < batch.Length; i++)
            {
                var (track, failed) = batch[i];
                matched.Add(track);
                if (failed)
                    unavailable++;
                else if (track is null)
                    lost.Add(new LostTrack(group[i].Artist, group[i].Title));
            }
        }

        if (wanted.Count > 0 && unavailable > wanted.Count * MaxUnavailableShare)
            return new PlaylistReading.Unavailable();

        var cover = catalogue.CurrentValue;
        var playable = matched
            .OfType<DeezerTrack>()
            .DistinctBy(t => t.DeezerTrackId)
            .Select(t => new PlaylistTrack(t.DeezerTrackId, t.Artist, t.Title, TrackTitles.CleanDisplayTitle(t.Title), cover.CoverUrl(t.CoverHash)))
            .ToList();
        // L'image de la playlist : son adresse seulement (serveur d'images de Spotify, jamais l'image), montrée en petit comme celle d'une playlist Deezer.
        return new PlaylistReading.Found(new PlaylistContent(
            SpotifyPlaylistLink.StableId(playlist.Id), playlist.Title, wanted.Count, playable, CoverUrl: playlist.CoverUrl, Origin: new PlaylistOrigin(SpotifyPlaylistLink.CanonicalLink(playlist.Id)), SourceTracks: wanted.Count, LostTracks: lost));
    }

    private async Task<(DeezerTrack? Track, bool Failed)> SearchOneAsync(SpotifyTrack wanted, CancellationToken ct)
    {
        var lookup = await search.SearchAsync(SpotifyMatching.Query(wanted), ResultsPerSearch, ct);
        return lookup switch
        {
            SearchLookup.Found found => (SpotifyMatching.Pick(wanted, found.Tracks), false),
            _ => (null, true),
        };
    }
}

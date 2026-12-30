using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;
using InSeconds.Api.Testing.Deezer;

namespace InSeconds.Api.Testing.Spotify;

/// <summary>
/// Le faux Spotify de l'hôte de test : jamais un appel à open.spotify.com (ni en E2E ni en local). <see cref="KnownPlaylistId"/> est une playlist de
/// <see cref="FoundTracks"/> morceaux que le faux Deezer retrouve (« E2E Track 5001 » et suivants) et de <see cref="LostTracks"/> qu'il ne connaît pas ; <see cref="UnavailableId"/>
/// ne répond pas (panne) ; toute autre est « introuvable ». Les tests qui ont besoin d'autre chose remplacent <see cref="ISpotifyPlaylists"/> eux-mêmes.
/// </summary>
public sealed class FakeSpotifyPlaylists : ISpotifyPlaylists
{
    public const string KnownPlaylistId = "E2ESPOTIFYPLAYLIST0001";

    public const string UnavailableId = "E2ESPOTIFYPLAYLIST0002";

    public const int FoundTracks = FakeDeezerHandler.NamedTrackCount;

    public const int LostTracks = 6;

    /// <summary>L'adresse de l'image de la playlist : le test E2E l'intercepte, rien n'est lu chez Spotify.</summary>
    public const string CoverUrl = "https://i.scdn.co/image/e2e-cover";

    public Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct) => Task.FromResult<SourceLookup>(playlistId switch
    {
        KnownPlaylistId => new SourceLookup.Found(new SourcePlaylist(
            playlistId, "Sons du week-end",
            [
                .. Enumerable.Range(0, FoundTracks).Select(i => new SourceTrack("E2E Artist", $"E2E Track {FakeDeezerHandler.PlaylistFirstTrackId + i}")),
                .. Enumerable.Range(1, LostTracks).Select(i => new SourceTrack($"Artiste perdu {i}", $"Chanson perdue {i}")),
            ], CoverUrl)),
        UnavailableId => new SourceLookup.Unavailable(),
        _ => new SourceLookup.NotFound(),
    });
}

public static class FakeSpotifyServiceCollectionExtensions
{
    /// <summary>Remplace la lecture de Spotify par <see cref="FakeSpotifyPlaylists"/>.</summary>
    public static IServiceCollection AddFakeSpotify(this IServiceCollection services)
    {
        services.AddSingleton<ISpotifyPlaylists, FakeSpotifyPlaylists>();
        return services;
    }
}

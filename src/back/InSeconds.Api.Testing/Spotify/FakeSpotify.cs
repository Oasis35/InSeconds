using InSeconds.Api.Modules.Catalogue.Persistence.Spotify;

namespace InSeconds.Api.Testing.Spotify;

/// <summary>
/// Le faux Spotify de l'hôte de test : toute playlist y est « introuvable », jamais un appel à open.spotify.com (ni en E2E ni en local). Les tests qui ont besoin
/// d'une playlist Spotify remplacent <see cref="ISpotifyPlaylists"/> eux-mêmes.
/// </summary>
public sealed class FakeSpotifyPlaylists : ISpotifyPlaylists
{
    public Task<SpotifyLookup> ReadAsync(string playlistId, CancellationToken ct) => Task.FromResult<SpotifyLookup>(new SpotifyLookup.NotFound());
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

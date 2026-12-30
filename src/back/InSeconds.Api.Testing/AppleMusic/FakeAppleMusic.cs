using InSeconds.Api.Modules.Catalogue.Persistence;
using InSeconds.Api.Modules.Catalogue.Persistence.AppleMusic;
using InSeconds.Api.Modules.Catalogue.Persistence.Conversion;
using InSeconds.Api.Testing.Deezer;

namespace InSeconds.Api.Testing.AppleMusic;

/// <summary>
/// Le faux Apple Music de l'hôte de test : jamais un appel à music.apple.com. <see cref="KnownPlaylistId"/> est une playlist de <see cref="FoundTracks"/> morceaux que le faux
/// Deezer retrouve et de <see cref="LostTracks"/> qu'il ne connaît pas ; <see cref="UnavailableId"/> ne répond pas (panne) ; toute autre est « introuvable ». L'interrupteur du
/// service (<c>Catalogue:AppleMusic:Enabled</c>) reste celui de l'application : fermé par défaut.
/// </summary>
public sealed class FakeAppleMusicPlaylists : IAppleMusicPlaylists
{
    public const string KnownPlaylistId = "pl.u-e2eapplemusic0001";

    public const string UnavailableId = "pl.u-e2eapplemusic0002";

    public const int FoundTracks = FakeDeezerHandler.NamedTrackCount;

    public const int LostTracks = 4;

    /// <summary>L'adresse de l'image de la playlist : le test E2E l'intercepte, rien n'est lu chez Apple.</summary>
    public const string CoverUrl = "https://is1-ssl.mzstatic.com/image/thumb/e2e-cover/300x300bb.jpg";

    public Task<SourceLookup> ReadAsync(string playlistId, CancellationToken ct) => Task.FromResult<SourceLookup>(playlistId switch
    {
        KnownPlaylistId => new SourceLookup.Found(new SourcePlaylist(
            playlistId, "Route de nuit",
            [
                .. Enumerable.Range(0, FoundTracks).Select(i => new SourceTrack("E2E Artist", $"E2E Track {FakeDeezerHandler.PlaylistFirstTrackId + i}")),
                .. Enumerable.Range(1, LostTracks).Select(i => new SourceTrack($"Artiste perdu {i}", $"Chanson perdue {i}")),
            ], CoverUrl)),
        UnavailableId => new SourceLookup.Unavailable(),
        _ => new SourceLookup.NotFound(),
    });
}

public static class FakeAppleMusicServiceCollectionExtensions
{
    /// <summary>Remplace la lecture d'Apple Music par <see cref="FakeAppleMusicPlaylists"/>.</summary>
    public static IServiceCollection AddFakeAppleMusic(this IServiceCollection services)
    {
        services.AddSingleton<IAppleMusicPlaylists, FakeAppleMusicPlaylists>();
        return services;
    }
}

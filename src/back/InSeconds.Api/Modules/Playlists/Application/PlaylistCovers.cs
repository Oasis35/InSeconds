namespace InSeconds.Api.Modules.Playlists.Application;

/// <summary>L'image d'une playlist, lue le temps d'une réponse : jamais écrite ni gardée (piège 47).</summary>
public interface IPlaylistCovers
{
    /// <summary>Les octets de l'image ; <c>null</c> si l'adresse n'est pas celle d'un serveur d'images de Deezer, ou s'il ne la donne pas.</summary>
    Task<byte[]?> ReadAsync(string? coverUrl, CancellationToken ct);
}

public sealed class DeezerPlaylistCovers(HttpClient http) : IPlaylistCovers
{
    /// <summary>nginx attend la réponse complète 5 s (<c>share-links.conf.template</c>) : au-delà, l'aperçu montre l'image fixe.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(3);

    /// <summary>Une image de playlist (250 × 250) pèse quelques dizaines de Ko.</summary>
    public const int MaxBytes = 1024 * 1024;

    public async Task<byte[]?> ReadAsync(string? coverUrl, CancellationToken ct)
    {
        // Deezer seulement : l'image d'une playlist Spotify ne passe jamais par le serveur.
        if (!Uri.TryCreate(coverUrl, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !uri.IsDefaultPort
            || !uri.Host.EndsWith(".dzcdn.net", StringComparison.OrdinalIgnoreCase))
            return null;
        try
        {
            return await http.GetByteArrayAsync(uri, ct);
        }
        catch (HttpRequestException)
        {
            return null;
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return null;
        }
    }
}

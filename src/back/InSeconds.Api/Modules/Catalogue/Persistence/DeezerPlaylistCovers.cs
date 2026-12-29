using InSeconds.Api.Modules.Catalogue.Contracts;
using InSeconds.Deezer;

namespace InSeconds.Api.Modules.Catalogue.Persistence;

/// <summary>L'image d'une playlist chez Deezer, dans un délai court : une messagerie attend l'aperçu.</summary>
public sealed class DeezerPlaylistCovers(IPlaylistImageSource images) : IPlaylistCovers
{
    /// <summary>nginx attend l'image composée 5 s (<c>share-links.conf.template</c>) : au-delà, l'aperçu montre l'image fixe.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(3);

    public async Task<byte[]?> ReadAsync(string? coverUrl, CancellationToken ct)
    {
        if (coverUrl is null)
            return null;
        using var limited = CancellationTokenSource.CreateLinkedTokenSource(ct);
        limited.CancelAfter(Timeout);
        try
        {
            return await images.DownloadImageAsync(coverUrl, limited.Token);
        }
        // Le délai d'ici, pas l'annulation de l'appelant (piège 13).
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
            return null;
        }
    }
}

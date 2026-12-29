namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Une playlist dont l'admin a masqué le titre et l'image aux joueurs : ils lisent <see cref="Challenge.GenericTitle"/>, sans image. Une ligne par playlist, quel que soit le créateur : le masque vaut donc
/// aussi pour un nouveau lien tiré de la même playlist, un renommage, un rafraîchissement ou un nouveau dépôt, même longtemps après : aucune purge ne le retire, seul l'admin le fait. Le vrai titre reste dans les défis, l'admin le voit toujours. Aucun joueur ici.
/// </summary>
public sealed class PlaylistTitleMask
{
    private PlaylistTitleMask()
    {
    }

    public long PlaylistId { get; private set; }

    public DateTimeOffset MaskedAt { get; private set; }
}

/// <summary>Ce qu'un joueur voit d'une playlist : son titre et l'adresse de son image, ou le titre générique sans image quand l'admin l'a masquée.</summary>
public sealed record ShownPlaylist(string Title, string? CoverUrl)
{
    public static ShownPlaylist Of(string title, string? coverUrl, bool masked) => masked ? new(Challenge.GenericTitle, null) : new(title, coverUrl);

    public static async Task<ShownPlaylist> OfAsync(Challenge challenge, IPlaylistTitleMasks masks, CancellationToken ct) =>
        Of(challenge.PlaylistTitle, challenge.PlaylistCoverUrl, (await masks.AmongAsync([challenge.PlaylistId], ct)).Count > 0);
}

/// <summary>Les titres masqués par l'admin. Chaque écriture est une instruction SQL qui part tout de suite, dans la transaction de l'appelant.</summary>
public interface IPlaylistTitleMasks
{
    /// <summary>Parmi ces playlists, celles dont le titre est masqué.</summary>
    Task<IReadOnlySet<long>> AmongAsync(IReadOnlyCollection<long> playlistIds, CancellationToken ct);

    /// <summary>Masque le titre ; sans effet s'il l'est déjà.</summary>
    Task MaskAsync(long playlistId, DateTimeOffset now, CancellationToken ct);

    /// <summary>Rétablit le titre ; sans effet s'il n'était pas masqué.</summary>
    Task UnmaskAsync(long playlistId, CancellationToken ct);
}

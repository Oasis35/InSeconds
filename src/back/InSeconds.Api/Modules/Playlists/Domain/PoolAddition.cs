using System.Security.Cryptography;
using System.Text;
using InSeconds.Api.Modules.Catalogue.Contracts;

namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Un morceau que le créateur d'un défi tiré d'une playlist Spotify a retrouvé à la main chez Deezer à la place d'un morceau que la conversion n'avait pas
/// trouvé. Il rejoint le pool des prochains tirages de ce créateur sur cette playlist (« Tirer 5 autres ») : les défis déjà tirés ne changent pas. Ni son ni
/// image (piège 47) : l'identifiant Deezer, l'artiste, le titre et l'adresse de la pochette. <see cref="SourceKey"/> dit quel morceau perdu de Spotify il
/// remplace (une empreinte, jamais le texte de Spotify). Supprimé avec le compte, et avec les défis de cette playlist quand la purge les retire tous.
/// </summary>
public sealed class PoolAddition
{
    /// <summary>Au plus autant de morceaux ajoutés que Spotify n'en rend (une playlist Spotify n'en livre pas plus).</summary>
    public const int MaxPerPlaylist = PlaylistContent.ConversionTrackLimit;

    public const int TextLength = 200;

    public const int CoverUrlLength = 300;

    public const int SourceKeyLength = 32;

    private PoolAddition()
    {
    }

    public Guid CreatorId { get; private set; }

    /// <summary>L'identifiant stable de la playlist (celui de <see cref="Challenge.PlaylistId"/>).</summary>
    public long PlaylistId { get; private set; }

    public long DeezerTrackId { get; private set; }

    /// <summary>L'empreinte du morceau perdu que celui-ci remplace (<see cref="KeyOf"/>).</summary>
    public string SourceKey { get; private set; } = "";

    public string Artist { get; private set; } = "";

    public string Title { get; private set; } = "";

    public string DisplayTitle { get; private set; } = "";

    public string? CoverUrl { get; private set; }

    public DateTimeOffset AddedAt { get; private set; }

    public static PoolAddition Create(Guid creatorId, long playlistId, string sourceKey, PlaylistTrack track, DateTimeOffset now)
    {
        ArgumentNullException.ThrowIfNull(track);
        return new PoolAddition
        {
            CreatorId = creatorId,
            PlaylistId = playlistId,
            DeezerTrackId = track.DeezerTrackId,
            SourceKey = sourceKey.Length > SourceKeyLength ? sourceKey[..SourceKeyLength] : sourceKey,
            Artist = Cut(track.Artist),
            Title = Cut(track.Title),
            DisplayTitle = Cut(track.DisplayTitle),
            CoverUrl = track.CoverUrl is { Length: <= CoverUrlLength } url ? url : null,
            AddedAt = now,
        };
    }

    /// <summary>Le morceau tel que le tirage le lit.</summary>
    public PlaylistTrack ToTrack() => new(DeezerTrackId, Artist, Title, DisplayTitle, CoverUrl);

    /// <summary>
    /// L'empreinte d'un morceau perdu (artiste et titre tels que Spotify les donne) : la même fonction relie un ajout au morceau perdu qu'il remplace, sans
    /// garder le texte de Spotify.
    /// </summary>
    public static string KeyOf(string artist, string title)
    {
        var text = artist.Trim().ToLowerInvariant() + "\n" + title.Trim().ToLowerInvariant();
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..SourceKeyLength].ToLowerInvariant();
    }

    private static string Cut(string text) => text.Length > TextLength ? text[..TextLength] : text;
}

/// <summary>Les morceaux ajoutés à la main au pool d'un créateur sur une playlist (<see cref="PoolAddition"/>).</summary>
public interface IPoolAdditionStore
{
    /// <summary>
    /// Prend le verrou consultatif de ce créateur sur cette playlist, jusqu'à la fin de la transaction : deux ajouts simultanés se suivent, le second voit le
    /// premier (idempotence, plafond). Exige la transaction Wolverine.
    /// </summary>
    Task LockAsync(Guid creatorId, long playlistId, CancellationToken ct);

    /// <summary>Les ajouts de ce créateur sur cette playlist.</summary>
    Task<IReadOnlyList<PoolAddition>> ListAsync(Guid creatorId, long playlistId, CancellationToken ct);

    void Add(PoolAddition addition);

    /// <summary>Supprime les ajouts dont plus aucun défi du même créateur ne porte la playlist (purge). Rend leur nombre.</summary>
    Task<int> DeleteOrphansAsync(CancellationToken ct);
}

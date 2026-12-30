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
    /// <summary>Les morceaux retrouvés à la main d'une playlist, au plus : chacun se cherche un par un, quel que soit le nombre de morceaux que son service rend.</summary>
    public const int MaxPerPlaylist = 100;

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

    /// <summary>Ce que l'on sait de l'extrait du morceau ; un morceau <see cref="PreviewState.Silent"/> n'est jamais tiré.</summary>
    public PreviewState PreviewState { get; private set; }

    /// <summary>La dernière vérification de l'extrait (ou sa réservation en file) ; <c>null</c> tant qu'aucune n'a eu lieu.</summary>
    public DateTimeOffset? PreviewCheckedAt { get; private set; }

    /// <summary>Le morceau peut être tiré : tout sauf un muet (un morceau jamais vérifié est tiré comme un jouable). Le seul endroit qui dit ce qu'est un muet pour le tirage.</summary>
    public bool IsDrawable => PreviewState != PreviewState.Silent;

    /// <summary>Un morceau vérifié à l'instant (relu chez Deezer par <c>GetTrackAsync</c> avant l'ajout) est jouable.</summary>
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
            PreviewState = PreviewState.Playable,
            PreviewCheckedAt = now,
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

    /// <summary>
    /// Un perdu retrouvé n'est plus perdu : parmi les perdus d'une conversion, ceux qu'aucun ajout ne remplace. <paramref name="retrievedKeys"/> : les
    /// <see cref="SourceKey"/> du pool, **muets compris** (un retrouvé devenu muet est compté avec les muets du pool, jamais une seconde fois parmi les perdus).
    /// </summary>
    public static List<LostTrack> StillLost(IEnumerable<LostTrack> lost, IEnumerable<string> retrievedKeys)
    {
        var keys = retrievedKeys.ToHashSet();
        return [.. lost.Where(l => !keys.Contains(KeyOf(l.Artist, l.Title)))];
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

    /// <summary>Combien de morceaux jouables (ou jamais vérifiés) et muets ce créateur a dans le pool de chacune de ses playlists.</summary>
    Task<IReadOnlyDictionary<long, PoolCounts>> CountByPlaylistAsync(Guid creatorId, CancellationToken ct);

    /// <summary>Pour chaque playlist de ce créateur qui a au moins un morceau muet dans son pool : les identifiants des morceaux qui se tirent et ceux des muets (de quoi voir lesquels ont une version jouable).</summary>
    Task<IReadOnlyDictionary<long, PoolMembers>> ListPoolsWithSilentAsync(Guid creatorId, CancellationToken ct);

    /// <summary>
    /// Réserve la vérification des extraits du pool de ce créateur sur cette playlist : les morceaux jamais vérifiés ou vérifiés avant <paramref name="staleBefore"/>
    /// sont marqués vérifiés à <paramref name="now"/> d'un coup (une autre ouverture ne les remet pas en file) et leurs identifiants Deezer rendus.
    /// Écriture immédiate : participe à la transaction de l'appelant s'il en a une.
    /// </summary>
    Task<IReadOnlyList<long>> ClaimPreviewChecksAsync(Guid creatorId, long playlistId, DateTimeOffset staleBefore, DateTimeOffset now, CancellationToken ct);

    /// <summary>
    /// Note l'état des extraits après une vérification. <paramref name="unanswered"/> : morceaux sur lesquels Deezer n'a pas répondu (état inchangé, piège 16) dont la
    /// date de vérification est reportée à <paramref name="retryAt"/>, pour qu'ils reviennent plus tôt. Écriture immédiate.
    /// </summary>
    Task RecordPreviewStatesAsync(
        Guid creatorId, long playlistId, IReadOnlyCollection<long> playable, IReadOnlyCollection<long> silent, IReadOnlyCollection<long> unanswered,
        DateTimeOffset now, DateTimeOffset retryAt, CancellationToken ct);

    /// <summary>Un muet vu au jeu (Deezer a répondu « sans extrait ») : marque ces morceaux muets dans le pool de ce créateur sur cette playlist. Écriture immédiate.</summary>
    Task MarkSilentAsync(Guid creatorId, long playlistId, IReadOnlyCollection<long> deezerTrackIds, DateTimeOffset now, CancellationToken ct);

    /// <summary>Supprime les morceaux de ce créateur sur cette playlist qui ne sont pas dans <paramref name="keep"/> (l'édition d'une playlist à la main). Écriture immédiate.</summary>
    Task DeleteExceptAsync(Guid creatorId, long playlistId, IReadOnlyCollection<long> keep, CancellationToken ct);

    /// <summary>Supprime tous les ajouts de ce créateur sur cette playlist (il la supprime). Écriture immédiate.</summary>
    Task DeleteOfCreatorAsync(Guid creatorId, long playlistId, CancellationToken ct);

    /// <summary>Supprime les ajouts dont plus aucun défi du même créateur ne porte la playlist (purge). Rend leur nombre.</summary>
    Task<int> DeleteOrphansAsync(CancellationToken ct);
}

/// <summary>L'état de l'extrait d'un morceau du pool : inconnu (jamais vérifié, tiré comme un jouable), jouable, ou muet (Deezer n'annonce plus d'extrait : jamais tiré).</summary>
public enum PreviewState
{
    Unknown = 0,
    Playable = 1,
    Silent = 2,
}

/// <summary>Le pool d'une playlist : combien de morceaux se tirent (jouables ou jamais vérifiés) et combien sont muets.</summary>
public sealed record PoolCounts(int Playable, int Silent);

/// <summary>Les identifiants Deezer d'un pool : ceux qui se tirent (jouables ou jamais vérifiés) et les muets.</summary>
public sealed record PoolMembers(IReadOnlyList<long> Drawable, IReadOnlyList<long> Silent);

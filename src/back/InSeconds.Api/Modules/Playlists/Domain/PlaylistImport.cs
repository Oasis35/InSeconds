namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>
/// Une playlist à convertir, en file : le joueur l'a collée, son défi se prépare en arrière-plan (<c>ImportPlaylist</c>). La ligne disparaît quand le défi est créé ;
/// un échec la garde avec son code, jusqu'à ce que le joueur la retire ou la relance. Dans l'effacement et l'export du créateur (piège 48).
/// </summary>
public sealed class PlaylistImport
{
    public const int LinkLength = 300;
    public const int ErrorCodeLength = 64;

    /// <summary>Les préparations d'un joueur en même temps : de quoi en coller plusieurs, pas de quoi remplir la file à lui seul.</summary>
    public const int MaxPerPlayer = 3;

    /// <summary>En file depuis plus que cela sans avoir commencé : le message est perdu, la préparation se dit en échec.</summary>
    public static readonly TimeSpan StaleWaitingAfter = TimeSpan.FromHours(2);

    /// <summary>Le délai d'un message qui convertit une playlist, en secondes : 300 morceaux au staging (4 min) après l'attente de la conversion en cours.</summary>
    public const int MessageTimeoutSeconds = 600;

    /// <summary>Commencée depuis plus que cela sans aboutir (une conversion a <see cref="MessageTimeoutSeconds"/> au plus) : en échec.</summary>
    public static readonly TimeSpan StaleRunningAfter = TimeSpan.FromMinutes(20);

    /// <summary>Au-delà, la purge de nuit la retire : avec la purge d'une nuit à l'autre, une semaine au plus (<c>/privacy</c>).</summary>
    public static readonly TimeSpan KeptFor = TimeSpan.FromDays(6);

    private PlaylistImport()
    {
    }

    public Guid Id { get; private set; }
    public Guid CreatorId { get; private set; }

    /// <summary>Le lien canonique de la playlist (jamais le texte collé).</summary>
    public string Link { get; private set; } = "";

    public string Title { get; private set; } = "";
    public string? CoverUrl { get; private set; }
    public int TrackCount { get; private set; }
    public string? ErrorCode { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }

    /// <summary>Le début de la conversion ; <c>null</c> : elle attend son tour.</summary>
    public DateTimeOffset? StartedAt { get; private set; }

    public static PlaylistImport Create(Guid creatorId, string link, string title, string? coverUrl, int trackCount, DateTimeOffset now) => new()
    {
        Id = Guid.CreateVersion7(now),
        CreatorId = creatorId,
        Link = link,
        Title = title.Length > Challenge.PlaylistTitleLength ? title[..Challenge.PlaylistTitleLength] : title,
        CoverUrl = coverUrl?.Length > Challenge.PlaylistCoverUrlLength ? null : coverUrl,
        TrackCount = trackCount,
        CreatedAt = now,
    };

    public bool IsPending(DateTimeOffset now) =>
        ErrorCode is null && (StartedAt is { } started ? now - started < StaleRunningAfter : now - CreatedAt < StaleWaitingAfter);

    /// <summary>Relancer une préparation en échec : elle reprend sa place à la fin de la file.</summary>
    public void Restart(DateTimeOffset now)
    {
        ErrorCode = null;
        StartedAt = null;
        CreatedAt = now;
    }
}

public interface IPlaylistImportStore
{
    void Add(PlaylistImport import);

    Task<PlaylistImport?> FindAsync(Guid id, CancellationToken ct);

    /// <summary>Celles d'un joueur, de la plus récente à la moins récente.</summary>
    Task<IReadOnlyList<PlaylistImport>> ListAsync(Guid creatorId, CancellationToken ct);

    /// <summary>Les préparations encore en cours ou en attente (tous joueurs, <see cref="PlaylistImport.IsPending"/>) : leurs dates, pour dire combien passent avant.</summary>
    Task<IReadOnlyList<DateTimeOffset>> PendingCreatedAtAsync(DateTimeOffset now, CancellationToken ct);

    /// <summary>Note le début de la conversion, tout de suite hors transaction.</summary>
    Task MarkStartedAsync(Guid id, DateTimeOffset now, CancellationToken ct);

    /// <summary>Marque l'échec sans rien faire si la ligne a disparu (retirée par le joueur).</summary>
    Task FailAsync(Guid id, string errorCode, CancellationToken ct);

    /// <summary>Retire la ligne tout de suite ; <c>false</c> si elle n'y est plus.</summary>
    Task<bool> DeleteAsync(Guid id, CancellationToken ct);

    Task<int> PurgeBeforeAsync(DateTimeOffset cutoff, CancellationToken ct);
}

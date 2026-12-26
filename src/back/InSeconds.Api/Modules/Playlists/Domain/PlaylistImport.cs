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

    /// <summary>Au-delà, une préparation jamais aboutie (message perdu) se dit en échec.</summary>
    public static readonly TimeSpan StaleAfter = TimeSpan.FromMinutes(30);

    /// <summary>Au-delà, la purge de nuit la retire.</summary>
    public static readonly TimeSpan KeptFor = TimeSpan.FromDays(7);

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

    public static PlaylistImport Create(Guid creatorId, string link, string title, string? coverUrl, int trackCount, DateTimeOffset now) => new()
    {
        Id = Guid.CreateVersion7(now),
        CreatorId = creatorId,
        Link = link,
        Title = title,
        CoverUrl = coverUrl,
        TrackCount = trackCount,
        CreatedAt = now,
    };

    public bool IsPending(DateTimeOffset now) => ErrorCode is null && now - CreatedAt < StaleAfter;

    /// <summary>Relancer une préparation en échec : elle reprend sa place à la fin de la file.</summary>
    public void Restart(DateTimeOffset now)
    {
        ErrorCode = null;
        CreatedAt = now;
    }
}

public interface IPlaylistImportStore
{
    void Add(PlaylistImport import);

    Task<PlaylistImport?> FindAsync(Guid id, CancellationToken ct);

    /// <summary>Celles d'un joueur, de la plus récente à la moins récente.</summary>
    Task<IReadOnlyList<PlaylistImport>> ListAsync(Guid creatorId, CancellationToken ct);

    /// <summary>Les préparations encore en file (tous joueurs) créées depuis <paramref name="since"/> : leurs dates, pour dire combien passent avant.</summary>
    Task<IReadOnlyList<DateTimeOffset>> PendingSinceAsync(DateTimeOffset since, CancellationToken ct);

    /// <summary>Marque l'échec sans rien faire si la ligne a disparu (retirée par le joueur).</summary>
    Task FailAsync(Guid id, string errorCode, CancellationToken ct);

    /// <summary>Retire la ligne tout de suite ; <c>false</c> si elle n'y est plus.</summary>
    Task<bool> DeleteAsync(Guid id, CancellationToken ct);

    Task<int> PurgeBeforeAsync(DateTimeOffset cutoff, CancellationToken ct);
}

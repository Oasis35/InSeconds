namespace InSeconds.Api.Modules.Playlists.Domain;

/// <summary>Ce qu'une vérification a trouvé : la source (Deezer, Spotify) ou les extraits du pool stocké chez nous.</summary>
public enum RefreshScope : short
{
    Source = 0,
    Pool = 1,
}

/// <summary>Ce qui a changé pour un morceau : ajouté, retiré, devenu muet, redevenu jouable (pool), remplacé ou sans version (recherche des muets).</summary>
public enum RefreshChangeKind : short
{
    Added = 0,
    Removed = 1,
    TurnedSilent = 2,
    PlayableAgain = 3,

    /// <summary>Un titre muet d'une playlist Deezer auquel la recherche a trouvé une version jouable.</summary>
    Replaced = 4,

    /// <summary>Un titre muet cherché sans trouver de version.</summary>
    NoVersion = 5,
}

/// <summary>
/// Une ligne du journal des vérifications d'une playlist : **seulement ce qui a changé** (la taille, les jouables et les muets, une playlist disparue, un morceau du pool
/// devenu muet ou redevenu jouable). Une vérification qui ne change rien n'écrit rien. Rattachée à la playlist (l'identifiant Deezer), jamais à un joueur : aucune
/// colonne <c>player_id</c>, rien à exporter ni à effacer ; purgée avec la playlist et au bout de <see cref="PlaylistsRules.JournalRetentionDays"/> jours.
/// Aucun audio, aucune pochette, aucune adresse d'extrait (pièges 14 et 47).
/// </summary>
public sealed class RefreshRun
{
    private RefreshRun()
    {
    }

    public long Id { get; private set; }

    public long PlaylistId { get; private set; }

    public RefreshScope Scope { get; private set; }

    public DateTimeOffset At { get; private set; }

    /// <summary>La vérification a été demandée par l'admin (« Actualiser »), non lancée par le rythme normal.</summary>
    public bool Forced { get; private set; }

    /// <summary>Deezer a dit que la playlist n'existe plus (ou n'est plus publique).</summary>
    public bool Gone { get; private set; }

    public int? AnnouncedBefore { get; private set; }

    public int? AnnouncedAfter { get; private set; }

    public int? PlayableBefore { get; private set; }

    public int? PlayableAfter { get; private set; }

    public int? SilentBefore { get; private set; }

    public int? SilentAfter { get; private set; }

    public List<RefreshChange> Changes { get; private set; } = [];
}

/// <summary>Un morceau dont l'état a changé lors d'une vérification ou d'une recherche des muets.</summary>
public sealed class RefreshChange
{
    private RefreshChange()
    {
    }

    public long Id { get; private set; }

    public long RunId { get; private set; }

    public long DeezerTrackId { get; private set; }

    public string Artist { get; private set; } = string.Empty;

    public string Title { get; private set; } = string.Empty;

    public RefreshChangeKind Kind { get; private set; }

    /// <summary>La version jouable trouvée (<see cref="RefreshChangeKind.Replaced"/> seulement).</summary>
    public string? ReplacementArtist { get; private set; }

    public string? ReplacementTitle { get; private set; }
}

/// <summary>Ce que le handler de vérification confie au journal ; le store en fait des lignes.</summary>
public sealed record RefreshRunEntry(
    long PlaylistId, RefreshScope Scope, DateTimeOffset At, bool Forced, bool Gone, int? AnnouncedBefore, int? AnnouncedAfter, int? PlayableBefore, int? PlayableAfter,
    int? SilentBefore, int? SilentAfter, IReadOnlyList<RefreshChangeEntry> Changes);

public sealed record RefreshChangeEntry(long DeezerTrackId, string Artist, string Title, RefreshChangeKind Kind, string? ReplacementArtist = null, string? ReplacementTitle = null);

/// <summary>Le journal des vérifications : écrit par la vérification, purgé la nuit, lu par l'écran Playlists de l'admin (<see cref="IPlaylistAdminQueries"/>).</summary>
public interface IRefreshJournal
{
    /// <summary>Écrit une ligne et ses changements.</summary>
    Task RecordAsync(RefreshRunEntry entry, CancellationToken ct);

    /// <summary>Supprime les lignes plus anciennes que <paramref name="before"/>, puis celles d'une playlist dont plus aucun défi ne se sert (sauf une playlist supprimée par son créateur, que l'admin garde). Rend le nombre de lignes supprimées.</summary>
    Task<int> PurgeAsync(DateTimeOffset before, CancellationToken ct);

    /// <summary>Supprime tout le journal d'une playlist (celle d'un créateur qui la supprime, faite à la main : elle n'est partagée avec personne). Écriture immédiate.</summary>
    Task DeleteOfPlaylistAsync(long playlistId, CancellationToken ct);
}

/// <summary>Une ligne du journal d'une playlist, avec le nombre de morceaux dont l'état a changé.</summary>
public sealed record RefreshRunRow(
    long Id, RefreshScope Scope, DateTimeOffset At, bool Forced, bool Gone, int? AnnouncedBefore, int? AnnouncedAfter, int? PlayableBefore, int? PlayableAfter, int? SilentBefore,
    int? SilentAfter, int ChangeCount);

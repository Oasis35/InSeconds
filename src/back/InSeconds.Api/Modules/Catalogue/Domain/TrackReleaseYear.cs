namespace InSeconds.Api.Modules.Catalogue.Domain;

/// <summary>
/// Les années de sortie d'un morceau cherché pour un mode qui le fait jouer sans qu'il soit au pool. Des métadonnées du morceau seulement : aucun joueur,
/// aucune playlist, aucun nom ni image.
/// </summary>
public sealed class TrackReleaseYear
{
    /// <summary>Aucun enregistrement n'est plus ancien : une année inférieure est une erreur de saisie.</summary>
    private const int OldestRecordingYear = 1900;

    private TrackReleaseYear()
    {
    }

    public long DeezerTrackId { get; private set; }

    /// <summary>Le code de l'enregistrement lu chez Deezer ; vide : MusicBrainz n'a rien à quoi répondre.</summary>
    public string? Isrc { get; private set; }

    /// <summary>L'année de Deezer (souvent celle d'une réédition) : le secours tant que MusicBrainz n'a rien donné.</summary>
    public short? DeezerYear { get; private set; }

    public short? MusicBrainzYear { get; private set; }

    /// <summary>Quand MusicBrainz a répondu, avec ou sans année ; vide : à demander.</summary>
    public DateTimeOffset? MusicBrainzCheckedAt { get; private set; }

    public DateTimeOffset CreatedAt { get; private set; }

    public bool NeedsMusicBrainz => Isrc is not null && MusicBrainzCheckedAt is null;

    public static TrackReleaseYear Create(long deezerTrackId, string? isrc, int? deezerYear, DateTimeOffset now) => new()
    {
        DeezerTrackId = deezerTrackId,
        Isrc = isrc is { Length: Track.IsrcLength } ? isrc : null,
        DeezerYear = Plausible(deezerYear, now),
        CreatedAt = now,
    };

    /// <summary>La réponse de MusicBrainz (<c>null</c> : il ne sait pas).</summary>
    public void RecordMusicBrainz(int? year, DateTimeOffset now)
    {
        MusicBrainzCheckedAt = now;
        MusicBrainzYear = Plausible(year, now);
    }

    private static short? Plausible(int? year, DateTimeOffset now) =>
        year is { } found && found >= OldestRecordingYear && found <= now.Year ? (short)found : null;
}

/// <summary>Ce que le pool sait d'un de ces morceaux : son année, et si MusicBrainz l'a déjà vérifiée.</summary>
public sealed record PoolReleaseYear(long DeezerTrackId, short? Year, bool Verified);

/// <summary>Le stockage des années de sortie hors pool.</summary>
public interface IReleaseYearStore
{
    Task<IReadOnlyList<TrackReleaseYear>> FindAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    Task<IReadOnlyList<PoolReleaseYear>> FindInPoolAsync(IReadOnlyCollection<long> deezerTrackIds, CancellationToken ct);

    /// <summary>Enregistre tout de suite ; une ligne déjà là est gardée telle quelle.</summary>
    Task AddAsync(TrackReleaseYear year, CancellationToken ct);

    /// <summary>Enregistre tout de suite la réponse de MusicBrainz.</summary>
    Task SaveMusicBrainzAsync(TrackReleaseYear year, CancellationToken ct);
}

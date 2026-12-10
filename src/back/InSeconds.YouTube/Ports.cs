namespace InSeconds.YouTube;

/// <summary>
/// Une vidéo telle que YouTube la décrit. <see cref="Views"/>, <see cref="DurationSeconds"/> et <see cref="PublishedAt"/> sont vides quand la réponse
/// ne les donne pas (vues masquées, direct sans durée). <see cref="Embeddable"/> dit si la vidéo peut être lue dans un lecteur intégré.
/// </summary>
public sealed record VideoDetails(
    string VideoId, string Title, string Channel, long? Views, int? DurationSeconds, DateTimeOffset? PublishedAt, bool Embeddable);

/// <summary>Résultat d'une recherche de vidéos : « rien trouvé » (<see cref="Found"/> vide) n'est ni le quota atteint ni une panne.</summary>
public abstract record VideoSearchLookup
{
    private VideoSearchLookup()
    {
    }

    /// <summary>Les identifiants de vidéo, dans l'ordre pertinent de YouTube.</summary>
    public sealed record Found(IReadOnlyList<string> VideoIds) : VideoSearchLookup;

    /// <summary>Le quota quotidien de l'API est atteint : inutile de réessayer avant demain.</summary>
    public sealed record QuotaExceeded : VideoSearchLookup;

    /// <summary>YouTube demande de ralentir (429, ou 403 <c>rateLimitExceeded</c>) : ce n'est pas le quota quotidien, mais insister est inutile.</summary>
    public sealed record RateLimited : VideoSearchLookup;

    /// <summary>Pas de réponse exploitable (clé absente, erreur HTTP, délai).</summary>
    public sealed record Unavailable : VideoSearchLookup;
}

/// <summary>Résultat de la lecture des détails de vidéos. Une vidéo absente de la réponse (supprimée, privée) est absente de <see cref="Found"/>.</summary>
public abstract record VideoDetailsLookup
{
    private VideoDetailsLookup()
    {
    }

    public sealed record Found(IReadOnlyList<VideoDetails> Videos) : VideoDetailsLookup;

    public sealed record QuotaExceeded : VideoDetailsLookup;

    public sealed record Unavailable : VideoDetailsLookup;
}

/// <summary>Recherche de vidéos de musique par texte (jamais retentée : une recherche coûte 100 unités de quota).</summary>
public interface IVideoSearch
{
    Task<VideoSearchLookup> SearchAsync(string query, CancellationToken ct = default);
}

/// <summary>Durée, vues et disponibilité de vidéos connues par leur identifiant (une unité de quota par lot de 50).</summary>
public interface IVideoDetailsSource
{
    /// <summary>Faux quand aucune clé d'API n'est réglée : aucune requête n'est alors envoyée.</summary>
    bool IsConfigured { get; }

    Task<VideoDetailsLookup> GetVideosAsync(IReadOnlyCollection<string> videoIds, CancellationToken ct = default);
}

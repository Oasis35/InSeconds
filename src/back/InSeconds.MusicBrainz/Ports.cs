namespace InSeconds.MusicBrainz;

/// <summary>Ce que MusicBrainz dit d'un code ISRC.</summary>
public abstract record RecordingLookup
{
    /// <summary>Ce qu'il sait des enregistrements qui portent ce code : la fiche, et ce qu'elle renseigne.</summary>
    /// <param name="Year">L'année de la plus ancienne sortie.</param>
    /// <param name="Country">Le pays de rattachement du premier artiste crédité (code ISO 3166-1 à deux lettres), pas forcément de naissance.</param>
    /// <param name="RecordingId">L'identifiant MusicBrainz de l'enregistrement retenu, de quoi ouvrir sa fiche : celui relié à une œuvre, sinon le plus ancien.</param>
    /// <param name="IsCover">MusicBrainz dit que cet enregistrement reprend une œuvre.</param>
    /// <param name="IsLive">MusicBrainz dit que cet enregistrement est un live.</param>
    public sealed record Found(int? Year, string? Country = null, Guid? RecordingId = null, bool IsCover = false, bool IsLive = false) : RecordingLookup;

    /// <summary>Réponse déterminée : code inconnu, ou aucun enregistrement.</summary>
    public sealed record NotFound : RecordingLookup;

    /// <summary>Pas de réponse (panne, délai, limite de débit) : on ne sait rien.</summary>
    public sealed record Unavailable : RecordingLookup;
}

public interface IRecordingLookup
{
    /// <summary>L'année de première sortie de l'enregistrement, le pays de son artiste, et s'il est une reprise ou un live. Au plus une requête par seconde part (règle de MusicBrainz).</summary>
    Task<RecordingLookup> LookupAsync(string isrc, CancellationToken ct);
}
